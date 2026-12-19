//! Lifetime license and free trial (docs/adr/0010-licenca.md).
//!
//! - **Direct copies** (installer from GitHub): a 15-day trial from the first
//!   start on this computer, then a license key. A key is a small JSON payload
//!   signed with the seller's RSA private key (RSASSA-PKCS1-v1_5, SHA-256);
//!   the app checks the signature offline with the public key built in, so a
//!   key cannot be invented and no server is needed.
//! - **Microsoft Store copies**: the Store sells and tracks the license; the
//!   app asks Windows (`store.rs`). A key bought elsewhere works there too.
//!
//! Data is never touched: an expired trial only puts a lock screen in front of
//! the app, which still lets the user export everything.

pub mod key;
#[cfg(windows)]
pub mod store;

use serde::{Deserialize, Serialize};

pub use key::{verify, LicenseKey};

pub const TRIAL_DAYS: i64 = 15;
pub const TRIAL_MS: i64 = TRIAL_DAYS * 24 * 60 * 60 * 1000;
/// Microsoft Store product (Partner Center → Identidade do produto).
pub const STORE_PRODUCT_ID: &str = "9NVTNN5HM0BW";

/// Small named values kept outside the database: in the OS vault, which
/// survives uninstalling, and in a file next to the data as a second copy.
pub trait Slots: Send + Sync {
    fn get(&self, name: &str) -> Option<String>;
    fn set(&self, name: &str, value: &str) -> Result<(), String>;
}

/// The OS vault (`keyring`), account `license.<name>` of service IMUNIXX.
pub struct VaultSlots;

/// On Android the files in the app's private storage are the only copy.
#[cfg(mobile)]
impl Slots for VaultSlots {
    fn get(&self, _: &str) -> Option<String> {
        None
    }
    fn set(&self, _: &str, _: &str) -> Result<(), String> {
        Ok(())
    }
}

#[cfg(desktop)]
impl Slots for VaultSlots {
    fn get(&self, name: &str) -> Option<String> {
        keyring::Entry::new(crate::ai::vault::SERVICE, &format!("license.{name}")).ok()?.get_password().ok()
    }
    fn set(&self, name: &str, value: &str) -> Result<(), String> {
        keyring::Entry::new(crate::ai::vault::SERVICE, &format!("license.{name}"))
            .and_then(|e| e.set_password(value))
            .map_err(|e| format!("cofre do sistema: {e}"))
    }
}

/// Files in `<data>/license/`.
pub struct FileSlots(pub std::path::PathBuf);

impl Slots for FileSlots {
    fn get(&self, name: &str) -> Option<String> {
        std::fs::read_to_string(self.0.join(name)).ok().map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
    }
    fn set(&self, name: &str, value: &str) -> Result<(), String> {
        std::fs::create_dir_all(&self.0).map_err(|e| e.to_string())?;
        std::fs::write(self.0.join(name), value).map_err(|e| e.to_string())
    }
}

#[cfg(test)]
#[derive(Default)]
pub struct MemorySlots(pub std::sync::Mutex<std::collections::HashMap<String, String>>);

#[cfg(test)]
impl Slots for MemorySlots {
    fn get(&self, name: &str) -> Option<String> {
        self.0.lock().unwrap().get(name).cloned()
    }
    fn set(&self, name: &str, value: &str) -> Result<(), String> {
        self.0.lock().unwrap().insert(name.into(), value.into());
        Ok(())
    }
}

/// When the trial started and the latest time the app has seen, so turning
/// the clock back does not give more days.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct TrialClock {
    pub start: i64,
    pub seen: i64,
    /// First reading (by the computer's clock) that was behind `seen`. A clock
    /// that stays behind for a whole day of its own time is believed again:
    /// `seen` was a one-off jump forward (a wrong date at boot, a test).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub behind_since: Option<i64>,
}

/// Drift between saves that is still normal.
const CLOCK_TOLERANCE_MS: i64 = 10 * 60 * 1000;
/// How long a clock must keep running behind `seen` before it is believed.
const CLOCK_TRUST_AFTER_MS: i64 = 24 * 60 * 60 * 1000;

impl TrialClock {
    fn parse(s: &str) -> Option<Self> {
        serde_json::from_str::<Self>(s).ok().filter(|c| c.start > 0 && c.seen >= c.start)
    }
}

/// What the Store said about this copy (Store copies only).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoreLicense {
    pub active: bool,
    pub trial: bool,
    /// End of the Store trial, epoch ms (only when `trial`).
    pub trial_ends_at: Option<i64>,
    /// When it was read, epoch ms.
    pub checked_at: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LicenseStatus {
    /// "licensed", "trial" or "expired".
    pub state: &'static str,
    /// "direct" or "store": how this copy was installed.
    pub channel: &'static str,
    /// "key" or "store" when licensed.
    pub source: Option<&'static str>,
    pub licensed_to: Option<String>,
    pub licensed_email: Option<String>,
    pub platform: Option<String>,
    pub issued_at: Option<i64>,
    pub trial_days: i64,
    pub trial_ends_at: Option<i64>,
    /// The time the app went by (never earlier than a time it already saw).
    pub now: i64,
    /// The computer's clock is behind a time the app already saw.
    pub clock_behind: bool,
    pub store_product_id: &'static str,
}

/// Reads the trial clock from every slot (earliest start, latest time seen),
/// moves it to `now` and writes it back everywhere. Starts the trial when no
/// slot has one.
pub fn trial_clock(slots: &[&dyn Slots], now: i64) -> (TrialClock, bool) {
    let found: Vec<TrialClock> = slots.iter().filter_map(|s| s.get("trial").and_then(|v| TrialClock::parse(&v))).collect();
    let mut clock = match found.iter().map(|c| c.start).min() {
        Some(start) => TrialClock {
            start,
            seen: found.iter().map(|c| c.seen).max().unwrap_or(start),
            behind_since: found.iter().filter_map(|c| c.behind_since).min(),
        },
        None => TrialClock { start: now, seen: now, behind_since: None },
    };
    let mut behind = now + CLOCK_TOLERANCE_MS < clock.seen;
    if !behind {
        clock.seen = clock.seen.max(now);
        clock.behind_since = None;
    } else {
        match clock.behind_since {
            // Behind, and going forward with its own time for a day: believe
            // this clock. The trial start stays where it was.
            Some(since) if now >= since + CLOCK_TRUST_AFTER_MS => {
                clock.seen = now.max(clock.start);
                clock.behind_since = None;
                behind = false;
            }
            // Behind, but going back further than its first reading: start
            // counting again from here.
            Some(since) if now < since => clock.behind_since = Some(now),
            Some(_) => {}
            None => clock.behind_since = Some(now),
        }
    }
    let text = serde_json::to_string(&clock).unwrap_or_default();
    for s in slots {
        if s.get("trial").and_then(|v| TrialClock::parse(&v)) != Some(clock) {
            let _ = s.set("trial", &text);
        }
    }
    (clock, behind)
}

/// Dates past this (year 3000) mean "never": Windows uses 31/12/9999.
#[cfg_attr(not(windows), allow(dead_code))]
const NEVER_MS: i64 = 32_503_680_000_000;

/// What the answer means. A package installed outside the Store has no Store
/// license: Windows then answers with no SKU, or with an inactive "trial" that
/// ends on 31/12/9999. That is not an ended trial, so it becomes "no license"
/// and the local trial counts (`status`).
#[cfg_attr(not(windows), allow(dead_code))]
pub fn read_store_answer(active: bool, trial: bool, sku: &str, ends: Option<i64>, now: i64) -> StoreLicense {
    let never = ends.map_or(true, |e| e >= NEVER_MS);
    if sku.is_empty() || (!active && trial && never) {
        return StoreLicense { active: false, trial: false, trial_ends_at: None, checked_at: now };
    }
    let trial_ends_at = if trial && !never { ends } else { None };
    StoreLicense { active, trial, trial_ends_at, checked_at: now }
}

/// The first valid key in the slots.
pub fn stored_key(slots: &[&dyn Slots], public_key: &[u8]) -> Option<LicenseKey> {
    slots.iter().filter_map(|s| s.get("key")).find_map(|k| verify(&k, public_key).ok())
}

/// The state of this copy. `store` is what the Store answered (or the cached
/// answer); None for direct copies, or a Store copy that never got an answer.
pub fn status(
    channel: &'static str,
    key: Option<LicenseKey>,
    clock: TrialClock,
    clock_behind: bool,
    store: Option<StoreLicense>,
) -> LicenseStatus {
    let now = clock.seen;
    let mut s = LicenseStatus {
        state: "trial",
        channel,
        source: None,
        licensed_to: None,
        licensed_email: None,
        platform: None,
        issued_at: None,
        trial_days: TRIAL_DAYS,
        trial_ends_at: None,
        now,
        clock_behind,
        store_product_id: STORE_PRODUCT_ID,
    };
    if let Some(k) = key {
        s.state = "licensed";
        s.source = Some("key");
        s.licensed_to = Some(k.name);
        s.licensed_email = Some(k.email);
        s.platform = Some(k.platform);
        s.issued_at = Some(k.issued_at);
        return s;
    }
    match store {
        Some(l) if l.active && !l.trial => {
            s.state = "licensed";
            s.source = Some("store");
        }
        Some(l) if l.active && l.trial => {
            let ends = l.trial_ends_at.unwrap_or(clock.start + TRIAL_MS);
            s.trial_ends_at = Some(ends);
            s.state = if now < ends { "trial" } else { "expired" };
        }
        // A Store trial that ended.
        Some(l) if l.trial => {
            s.trial_ends_at = l.trial_ends_at;
            s.state = "expired";
        }
        // No Store license at all (a package installed outside the Store, or
        // Windows lost it) and no answer: the local trial counts.
        Some(_) | None => {
            let ends = clock.start + TRIAL_MS;
            s.trial_ends_at = Some(ends);
            s.state = if now < ends { "trial" } else { "expired" };
        }
    }
    s
}

#[cfg(test)]
mod tests {
    use super::*;

    const DAY: i64 = 24 * 60 * 60 * 1000;

    #[test]
    fn trial_starts_once_and_survives_a_lost_copy() {
        let vault = MemorySlots::default();
        let file = MemorySlots::default();
        let (c, _) = trial_clock(&[&vault, &file], 1_000);
        assert_eq!(c, TrialClock { start: 1_000, seen: 1_000, behind_since: None });
        // Reinstall that removed the data folder: the vault still has it.
        let fresh_file = MemorySlots::default();
        let (c, _) = trial_clock(&[&vault, &fresh_file], 5 * DAY);
        assert_eq!(c.start, 1_000);
        assert!(fresh_file.get("trial").is_some());
        // Vault unavailable but the file kept it.
        let empty_vault = MemorySlots::default();
        let (c, _) = trial_clock(&[&empty_vault, &fresh_file], 6 * DAY);
        assert_eq!(c.start, 1_000);
    }

    #[test]
    fn turning_the_clock_back_gives_no_extra_days() {
        let vault = MemorySlots::default();
        trial_clock(&[&vault], 0);
        let (c, behind) = trial_clock(&[&vault], 14 * DAY);
        assert!(!behind);
        let (c2, behind) = trial_clock(&[&vault], 2 * DAY);
        assert!(behind);
        assert_eq!(c2.seen, c.seen);
        let st = status("direct", None, c2, behind, None);
        assert_eq!(st.state, "trial");
        assert_eq!(st.now, 14 * DAY);
    }

    #[test]
    fn a_one_off_jump_forward_heals_after_a_day() {
        let vault = MemorySlots::default();
        let t0 = 1_000;
        trial_clock(&[&vault], t0);
        // Day 2: Windows boots with a date months ahead.
        let (c, _) = trial_clock(&[&vault], t0 + 200 * DAY);
        assert!(status("direct", None, c, false, None).state == "expired");
        // The clock is fixed: still day 2 by the real clock. Behind, for now.
        let (c, behind) = trial_clock(&[&vault], t0 + 2 * DAY);
        assert!(behind);
        assert_eq!(status("direct", None, c, behind, None).state, "expired");
        let (_, behind) = trial_clock(&[&vault], t0 + 2 * DAY + 12 * 60 * 60 * 1000);
        assert!(behind);
        // A day of the fixed clock later, it is believed again: day 3 of 15.
        let (c, behind) = trial_clock(&[&vault], t0 + 3 * DAY);
        assert!(!behind);
        let st = status("direct", None, c, behind, None);
        assert_eq!((st.state, st.now, st.trial_ends_at), ("trial", t0 + 3 * DAY, Some(t0 + TRIAL_MS)));
        // And it stays believed.
        let (_, behind) = trial_clock(&[&vault], t0 + 4 * DAY);
        assert!(!behind);
    }

    #[test]
    fn trial_ends_at_the_exact_moment() {
        let clock = |now| TrialClock { start: 1_000, seen: now, behind_since: None };
        let ends = 1_000 + TRIAL_MS;
        assert_eq!(status("direct", None, clock(ends - 1), false, None).state, "trial");
        assert_eq!(status("direct", None, clock(ends), false, None).state, "expired");
        assert_eq!(status("direct", None, clock(ends), false, None).trial_ends_at, Some(ends));
    }

    #[test]
    fn store_answer_decides_for_store_copies() {
        let clock = TrialClock { start: 0, seen: 100 * DAY, behind_since: None };
        let bought = StoreLicense { active: true, trial: false, trial_ends_at: None, checked_at: 0 };
        assert_eq!(status("store", None, clock, false, Some(bought)).state, "licensed");
        let trial = StoreLicense { active: true, trial: true, trial_ends_at: Some(101 * DAY), checked_at: 0 };
        let st = status("store", None, clock, false, Some(trial));
        assert_eq!((st.state, st.trial_ends_at), ("trial", Some(101 * DAY)));
        let over = StoreLicense { trial_ends_at: Some(99 * DAY), ..trial };
        assert_eq!(status("store", None, clock, false, Some(over)).state, "expired");
        let ended = StoreLicense { active: false, ..over };
        assert_eq!(status("store", None, clock, false, Some(ended)).state, "expired");
        // Sideloaded package: no Store license, the local 15 days count.
        let none = StoreLicense { active: false, trial: false, trial_ends_at: None, checked_at: 0 };
        assert_eq!(status("store", None, clock, false, Some(none)).state, "expired");
        let fresh = TrialClock { start: 0, seen: DAY, behind_since: None };
        let st = status("store", None, fresh, false, Some(none));
        assert_eq!((st.state, st.trial_ends_at), ("trial", Some(TRIAL_MS)));
    }

    #[test]
    fn package_outside_the_store_has_no_license() {
        let read = read_store_answer;
        let now = 1_800_000_000_000;
        // What Windows answered in CI for the sideloaded package.
        let year_9999 = 253_402_300_799_000;
        let l = read(false, true, "9NVTNN5HM0BW/0010", Some(year_9999), now);
        assert!(!l.active && !l.trial);
        assert!(!read(true, false, "", None, now).active);
        // A Store trial that really ended keeps its date.
        let ended = read(false, true, "9NVTNN5HM0BW/0010", Some(now - 1), now);
        assert_eq!((ended.active, ended.trial, ended.trial_ends_at), (false, true, Some(now - 1)));
        // Bought.
        let full = read(true, false, "9NVTNN5HM0BW/0010", Some(year_9999), now);
        assert_eq!((full.active, full.trial, full.trial_ends_at), (true, false, None));
    }
}
