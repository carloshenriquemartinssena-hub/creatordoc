//! License and free trial (docs/adr/0010-licenca.md). The frontend only asks
//! for the state and sends a pasted key; the checks happen here.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::time::Duration;

use tauri::{AppHandle, State};
use tauri_plugin_opener::OpenerExt;

use crate::distribution::Distribution;
use crate::error::{AppError, AppResult};
use crate::license::{self, key, FileSlots, LicenseStatus, Slots, StoreLicense, VaultSlots};

/// A Store answer younger than this is reused without asking Windows again.
const STORE_FRESH_MS: i64 = 60 * 60 * 1000;
/// Longest the app waits for Windows when it has no earlier answer (first
/// start), and when the user asks to check a purchase.
const STORE_WAIT_FIRST: Duration = Duration::from_secs(4);
const STORE_WAIT_RECHECK: Duration = Duration::from_secs(20);

type StoreQuery = Arc<dyn Fn(i64) -> Result<StoreLicense, String> + Send + Sync>;
type SlotList = Arc<Vec<Box<dyn Slots>>>;

pub struct LicenseState {
    channel: Distribution,
    slots: SlotList,
    public_key: Option<Vec<u8>>,
    store_query: StoreQuery,
    /// Serialises the trial clock and the key.
    busy: Mutex<()>,
    /// Last Store answer in this run; a late answer still lands here.
    store_memo: Arc<Mutex<Option<StoreLicense>>>,
    refreshing: Arc<AtomicBool>,
}

impl LicenseState {
    /// Nothing is read or written until the first call from the frontend.
    pub fn new(dir: std::path::PathBuf, channel: Distribution) -> Self {
        #[cfg(windows)]
        let store_query: StoreQuery = Arc::new(license::store::query);
        #[cfg(not(windows))]
        let store_query: StoreQuery = Arc::new(|_| Err("Microsoft Store só existe no Windows".into()));
        Self::with(channel, vec![Box::new(VaultSlots), Box::new(FileSlots(dir))], key::builtin_public_key(), store_query)
    }

    fn with(channel: Distribution, slots: Vec<Box<dyn Slots>>, public_key: Option<Vec<u8>>, store_query: StoreQuery) -> Self {
        Self {
            channel,
            slots: Arc::new(slots),
            public_key,
            store_query,
            busy: Mutex::new(()),
            store_memo: Arc::new(Mutex::new(None)),
            refreshing: Arc::new(AtomicBool::new(false)),
        }
    }

    fn slot_refs(&self) -> Vec<&dyn Slots> {
        self.slots.iter().map(|s| s.as_ref()).collect()
    }

    /// The state of this copy at `now`. `recheck_store` asks Windows again
    /// even when the last answer is recent ("Já comprei, verificar").
    pub fn status(&self, now: i64, recheck_store: bool) -> LicenseStatus {
        let (clock, behind, key) = {
            let _guard = self.busy.lock().unwrap_or_else(|e| e.into_inner());
            let slots = self.slot_refs();
            let (clock, behind) = license::trial_clock(&slots, now);
            let key = self.public_key.as_deref().and_then(|pk| license::stored_key(&slots, pk));
            (clock, behind, key)
        };
        let store = if key.is_none() && self.channel == Distribution::Store {
            self.store_answer(clock.seen, recheck_store)
        } else {
            None
        };
        license::status(self.channel.as_str(), key, clock, behind, store)
    }

    /// The Store answer to go by. With an earlier answer at hand, the app
    /// opens with it at once and asks Windows in the background; without one
    /// (first start) or on "Já comprei", it waits for Windows, up to a limit.
    fn store_answer(&self, now: i64, force: bool) -> Option<StoreLicense> {
        let memo = *self.store_memo.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(m) = memo {
            if !force && now - m.checked_at < STORE_FRESH_MS && m.checked_at <= now {
                return Some(m);
            }
        }
        let cached = memo.or_else(|| {
            self.slots
                .iter()
                .filter_map(|s| s.get("store").and_then(|t| serde_json::from_str::<StoreLicense>(&t).ok()))
                .max_by_key(|l| l.checked_at)
        });
        if cached.is_some() && !force {
            if !self.refreshing.swap(true, Ordering::SeqCst) {
                let done = self.ask_store(now);
                let flag = self.refreshing.clone();
                std::thread::spawn(move || {
                    let _ = done.recv();
                    flag.store(false, Ordering::SeqCst);
                });
            }
            return cached;
        }
        let wait = if force { STORE_WAIT_RECHECK } else { STORE_WAIT_FIRST };
        match self.ask_store(now).recv_timeout(wait) {
            Ok(Ok(answer)) => Some(answer),
            Ok(Err(e)) => {
                log::warn!("store license not read: {e}");
                cached
            }
            Err(_) => {
                log::warn!("store license: Windows did not answer in {wait:?}");
                cached
            }
        }
    }

    /// Asks Windows on its own thread. The answer is kept (memo and slots)
    /// even when nobody waits for it any more.
    fn ask_store(&self, now: i64) -> mpsc::Receiver<Result<StoreLicense, String>> {
        let (tx, rx) = mpsc::channel();
        let (query, memo, slots) = (self.store_query.clone(), self.store_memo.clone(), self.slots.clone());
        std::thread::spawn(move || {
            let result = query(now);
            if let Ok(answer) = result {
                *memo.lock().unwrap_or_else(|e| e.into_inner()) = Some(answer);
                if let Ok(text) = serde_json::to_string(&answer) {
                    for s in slots.iter() {
                        let _ = s.set("store", &text);
                    }
                }
            }
            let _ = tx.send(result);
        });
        rx
    }

    /// Checks a pasted key and keeps it in every slot that accepts it.
    pub fn activate(&self, text: &str, now: i64) -> AppResult<LicenseStatus> {
        let pk = self.public_key.as_deref().ok_or_else(|| {
            AppError::Other("Esta versão do IMUNIXX ainda não confere chaves. Atualize o app e tente de novo.".into())
        })?;
        let parsed = license::verify(text, pk).map_err(AppError::Other)?;
        let clean: String = text.chars().filter(|c| !c.is_whitespace() && *c != '"' && *c != '\'').collect();
        {
            let _guard = self.busy.lock().unwrap_or_else(|e| e.into_inner());
            let errors: Vec<String> = self.slots.iter().filter_map(|s| s.set("key", &clean).err()).collect();
            if errors.len() == self.slots.len() {
                return Err(AppError::Other(format!(
                    "A chave é válida, mas não foi possível guardá-la: {}",
                    errors.join("; ")
                )));
            }
        }
        log::info!("license activated: platform={}", parsed.platform);
        Ok(self.status(now, false))
    }
}

fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> T + Send + 'static) -> AppResult<T> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| AppError::Other(e.to_string()))
}

/// Runs off the UI thread: the vault and the Store may take a moment, and a
/// Store call must not block the window's thread.
#[tauri::command]
pub async fn license_status(state: State<'_, Arc<LicenseState>>, recheck_store: Option<bool>) -> AppResult<LicenseStatus> {
    let state = state.inner().clone();
    blocking(move || state.status(now_ms(), recheck_store.unwrap_or(false))).await
}

#[tauri::command]
pub async fn license_activate(state: State<'_, Arc<LicenseState>>, key: String) -> AppResult<LicenseStatus> {
    let state = state.inner().clone();
    blocking(move || state.activate(&key, now_ms())).await?
}

/// Opens this app's page in the Microsoft Store app, where the lifetime
/// license is bought (Store copies).
#[tauri::command]
pub fn license_open_store(app: AppHandle) -> AppResult<()> {
    let url = format!("ms-windows-store://pdp/?productid={}", license::STORE_PRODUCT_ID);
    app.opener().open_url(url, None::<&str>).map_err(|e| AppError::Other(e.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::license::MemorySlots;
    use std::sync::atomic::{AtomicUsize, Ordering};

    const DAY: i64 = 24 * 60 * 60 * 1000;
    const T0: i64 = 1_800_000_000_000;
    const TEST_SPKI: &str = include_str!("../license/fixtures/test-public-key.txt");
    const FROM_PAGE: &str = include_str!("../license/fixtures/key-from-page.txt");

    fn test_key() -> Vec<u8> {
        let t: String = TEST_SPKI.chars().filter(|c| !c.is_whitespace()).collect();
        key::spki_to_pkcs1(&key::b64_decode(&t).unwrap()).unwrap()
    }

    fn direct() -> LicenseState {
        LicenseState::with(
            Distribution::Direct,
            vec![Box::new(MemorySlots::default()), Box::new(MemorySlots::default())],
            Some(test_key()),
            Arc::new(|_| panic!("direct copies never ask the Store")),
        )
    }

    #[test]
    fn direct_copy_trial_then_lock_then_key() {
        let s = direct();
        let st = s.status(T0, false);
        assert_eq!((st.state, st.channel, st.trial_ends_at), ("trial", "direct", Some(T0 + 15 * DAY)));
        assert_eq!(s.status(T0 + 15 * DAY - 1, false).state, "trial");
        assert_eq!(s.status(T0 + 15 * DAY, false).state, "expired");

        assert!(s.activate("IMX1.abc.def", T0 + 16 * DAY).is_err());
        let st = s.activate(FROM_PAGE, T0 + 16 * DAY).unwrap();
        assert_eq!((st.state, st.source), ("licensed", Some("key")));
        assert_eq!(st.licensed_to.as_deref(), Some("Maria Teste"));
        // Kept: the next start is still licensed.
        assert_eq!(s.status(T0 + 400 * DAY, false).state, "licensed");
    }

    #[test]
    fn key_survives_when_one_slot_fails() {
        struct Broken;
        impl Slots for Broken {
            fn get(&self, _: &str) -> Option<String> {
                None
            }
            fn set(&self, _: &str, _: &str) -> Result<(), String> {
                Err("cofre fechado".into())
            }
        }
        let s = LicenseState::with(
            Distribution::Direct,
            vec![Box::new(Broken), Box::new(MemorySlots::default())],
            Some(test_key()),
            Arc::new(|_| unreachable!()),
        );
        assert_eq!(s.activate(FROM_PAGE, T0).unwrap().state, "licensed");
        let all_broken = LicenseState::with(Distribution::Direct, vec![Box::new(Broken)], Some(test_key()), Arc::new(|_| unreachable!()));
        let e = all_broken.activate(FROM_PAGE, T0).unwrap_err().to_string();
        assert!(e.contains("não foi possível guardá-la"), "{e}");
    }

    #[test]
    fn build_without_public_key_cannot_activate() {
        let s = LicenseState::with(Distribution::Direct, vec![Box::new(MemorySlots::default())], None, Arc::new(|_| unreachable!()));
        assert_eq!(s.status(T0, false).state, "trial");
        assert!(s.activate(FROM_PAGE, T0).unwrap_err().to_string().contains("Atualize"));
    }

    #[test]
    fn store_copy_asks_windows_and_keeps_the_last_answer() {
        let calls = Arc::new(AtomicUsize::new(0));
        let answers = Arc::new(Mutex::new(vec![
            Err("offline".to_string()),
            Ok(StoreLicense { active: true, trial: false, trial_ends_at: None, checked_at: T0 + 3 * DAY }),
            Ok(StoreLicense { active: true, trial: true, trial_ends_at: Some(T0 + 15 * DAY), checked_at: T0 }),
        ]));
        let (c, a) = (calls.clone(), answers.clone());
        let s = LicenseState::with(
            Distribution::Store,
            vec![Box::new(MemorySlots::default())],
            Some(test_key()),
            Arc::new(move |_| {
                c.fetch_add(1, Ordering::SeqCst);
                a.lock().unwrap().pop().unwrap()
            }),
        );
        // Store trial.
        let st = s.status(T0, false);
        assert_eq!((st.state, st.channel, st.trial_ends_at), ("trial", "store", Some(T0 + 15 * DAY)));
        // A recent answer is reused.
        s.status(T0 + 60_000, false);
        assert_eq!(calls.load(Ordering::SeqCst), 1);
        // "Já comprei, verificar" asks again: bought.
        let st = s.status(T0 + 3 * DAY, true);
        assert_eq!((st.state, st.source), ("licensed", Some("store")));
        // Windows cannot answer later: the last answer still counts, and the
        // app does not wait for the background check.
        assert_eq!(s.status(T0 + 30 * DAY, false).state, "licensed");
        for _ in 0..100 {
            if calls.load(Ordering::SeqCst) == 3 {
                break;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        assert_eq!(calls.load(Ordering::SeqCst), 3);
        assert_eq!(s.status(T0 + 30 * DAY + 1, false).state, "licensed");
    }

    #[test]
    fn slow_store_never_holds_the_window() {
        let slots: Vec<Box<dyn Slots>> = vec![Box::new(MemorySlots::default())];
        let bought = StoreLicense { active: true, trial: false, trial_ends_at: None, checked_at: T0 - 2 * DAY };
        slots[0].set("store", &serde_json::to_string(&bought).unwrap()).unwrap();
        let s = LicenseState::with(
            Distribution::Store,
            slots,
            Some(test_key()),
            Arc::new(|_| {
                std::thread::sleep(Duration::from_secs(30));
                Err("demorou".into())
            }),
        );
        // An earlier answer: the app opens with it at once.
        let started = std::time::Instant::now();
        assert_eq!(s.status(T0, false).state, "licensed");
        assert!(started.elapsed() < Duration::from_secs(1));

        // First start ever, Windows hanging: the local trial after a few seconds.
        let fresh = LicenseState::with(
            Distribution::Store,
            vec![Box::new(MemorySlots::default())],
            Some(test_key()),
            Arc::new(|_| {
                std::thread::sleep(Duration::from_secs(30));
                Err("demorou".into())
            }),
        );
        let started = std::time::Instant::now();
        assert_eq!(fresh.status(T0, false).state, "trial");
        assert!(started.elapsed() < STORE_WAIT_FIRST + Duration::from_secs(1));
    }
}
