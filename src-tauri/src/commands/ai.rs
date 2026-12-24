//! AI connections: keys go into the OS vault and never come back out to the
//! frontend; requests start only from a user action (docs/adr/0009).

use std::collections::{BTreeMap, HashMap};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use serde::Serialize;
use serde_json::json;
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_opener::OpenerExt;

use crate::ai::oauth::{self, Callback};
use crate::ai::vault::{check_key_shape, OsVault, SecretStore};
use crate::ai::{self, stream, Completion, CompletionRequest, ModelInfo, Provider};
use crate::error::{AppError, AppResult};

pub struct AiState {
    vault: Box<dyn SecretStore>,
    /// Cancels the sign-in that is waiting for the browser, if any.
    pending: Mutex<Option<Arc<AtomicBool>>>,
    /// Answers being written right now, by the id the screen gave them, so
    /// "Parar" can stop one.
    streams: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

impl AiState {
    pub fn new() -> Self {
        Self { vault: Box::new(OsVault), pending: Mutex::new(None), streams: Mutex::new(HashMap::new()) }
    }

    fn key(&self, p: Provider) -> AppResult<Option<String>> {
        if !p.needs_key() {
            return Ok(None);
        }
        self.vault.get(p).map_err(AppError::Other)
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiStatus {
    /// Which providers have a key saved in the vault. Never the key itself.
    pub connected: BTreeMap<&'static str, bool>,
    pub vault_error: Option<String>,
}

// Async (off the main thread): on Android the vault is a plugin that needs the main thread free.
#[tauri::command]
pub async fn ai_status(state: State<'_, Arc<AiState>>) -> AppResult<AiStatus> {
    let mut connected = BTreeMap::new();
    let mut vault_error = None;
    for p in Provider::ALL.into_iter().filter(|p| p.needs_key()) {
        match state.vault.get(p) {
            Ok(k) => {
                connected.insert(p.id(), k.is_some());
            }
            Err(e) => {
                connected.insert(p.id(), false);
                vault_error = Some(e);
            }
        }
    }
    Ok(AiStatus { connected, vault_error })
}

#[tauri::command]
pub async fn ai_save_key(state: State<'_, Arc<AiState>>, provider: Provider, key: String) -> AppResult<()> {
    let clean = check_key_shape(provider, &key).map_err(AppError::Invalid)?;
    state.vault.set(provider, &clean).map_err(AppError::Other)?;
    log::info!("ai key saved: provider={}", provider.id());
    Ok(())
}

#[tauri::command]
pub async fn ai_remove_key(state: State<'_, Arc<AiState>>, provider: Provider) -> AppResult<()> {
    state.vault.delete(provider).map_err(AppError::Other)?;
    log::info!("ai key removed: provider={}", provider.id());
    Ok(())
}

/// Signs in with OpenRouter in the browser and stores the key it returns.
#[tauri::command]
pub async fn ai_connect_openrouter(app: AppHandle, state: State<'_, Arc<AiState>>) -> AppResult<()> {
    let callback = Callback::bind().await.map_err(AppError::Other)?;
    let verifier = oauth::random_token(48).map_err(AppError::Other)?;
    let url = oauth::auth_url(&callback.url, &oauth::challenge(&verifier));
    let cancel = Arc::new(AtomicBool::new(false));
    if let Some(previous) = state.pending.lock().unwrap().replace(cancel.clone()) {
        previous.store(true, Ordering::SeqCst);
    }
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| AppError::Other(format!("não foi possível abrir o navegador: {e}")))?;

    let code = callback.code(oauth::WAIT, cancel.clone()).await;
    {
        let mut pending = state.pending.lock().unwrap();
        if pending.as_ref().is_some_and(|c| Arc::ptr_eq(c, &cancel)) {
            *pending = None;
        }
    }
    let code = code.map_err(AppError::Other)?;

    let client = ai::client().map_err(AppError::Other)?;
    let res = client
        .post(oauth::KEYS_URL)
        .json(&json!({ "code": code, "code_verifier": verifier, "code_challenge_method": "S256" }))
        .send()
        .await
        .map_err(|e| AppError::Other(ai::network_error(e)))?;
    let status = res.status().as_u16();
    let body = res.json::<serde_json::Value>().await.unwrap_or_default();
    let key = body.get("key").and_then(|k| k.as_str()).filter(|k| !k.is_empty());
    match (status, key) {
        (200..=299, Some(key)) => {
            state.vault.set(Provider::OpenRouter, key).map_err(AppError::Other)?;
            log::info!("openrouter connected");
            Ok(())
        }
        (403, _) => Err(AppError::Other("O OpenRouter não confirmou o login. Entre na sua conta do OpenRouter no navegador e tente de novo.".into())),
        _ => Err(AppError::Other(format!("O OpenRouter não devolveu a chave (erro {status}). Tente de novo."))),
    }
}

#[tauri::command]
pub fn ai_cancel_connect(state: State<'_, Arc<AiState>>) {
    if let Some(c) = state.pending.lock().unwrap().take() {
        c.store(true, Ordering::SeqCst);
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OllamaStatus {
    pub running: bool,
    pub models: Vec<ModelInfo>,
}

/// Looks for Ollama on this computer (127.0.0.1:11434). Nothing leaves the machine.
#[tauri::command]
pub async fn ai_ollama_status() -> AppResult<OllamaStatus> {
    let client = ai::client().map_err(AppError::Other)?;
    Ok(match ai::list_models(&client, Provider::Ollama, None).await {
        Ok(models) => OllamaStatus { running: true, models },
        Err(_) => OllamaStatus { running: false, models: vec![] },
    })
}

#[tauri::command]
pub async fn ai_models(state: State<'_, Arc<AiState>>, provider: Provider) -> AppResult<Vec<ModelInfo>> {
    let key = state.key(provider)?;
    let client = ai::client().map_err(AppError::Other)?;
    ai::list_models(&client, provider, key.as_deref()).await.map_err(AppError::Other)
}

#[tauri::command]
pub async fn ai_complete(state: State<'_, Arc<AiState>>, request: CompletionRequest) -> AppResult<Completion> {
    let key = state.key(request.provider)?;
    if request.provider.needs_key() && key.is_none() {
        return Err(AppError::Invalid("Conecte este provedor em Configurações → Conexões de IA.".into()));
    }
    let client = ai::client().map_err(AppError::Other)?;
    ai::complete(&client, &request, key.as_deref()).await.map_err(AppError::Other)
}

#[derive(Clone, Serialize)]
struct StreamPiece<'a> {
    id: &'a str,
    text: &'a str,
}

/// The Assistant: sends a conversation and emits `ai:stream` with each piece
/// of the answer as the model writes it. Resolves with the whole answer.
#[tauri::command]
pub async fn ai_chat_stream(app: AppHandle, state: State<'_, Arc<AiState>>, request: CompletionRequest, stream_id: String) -> AppResult<Completion> {
    if stream_id.is_empty() || stream_id.len() > 64 {
        return Err(AppError::Invalid("Identificador de resposta inválido.".into()));
    }
    let key = state.key(request.provider)?;
    if request.provider.needs_key() && key.is_none() {
        return Err(AppError::Invalid("Conecte este provedor em Configurações → Conexões de IA.".into()));
    }
    let stop = Arc::new(AtomicBool::new(false));
    state.streams.lock().unwrap().insert(stream_id.clone(), stop.clone());
    let result = async {
        let client = stream::client()?;
        let id = stream_id.as_str();
        stream::run(&client, &request, key.as_deref(), &|| stop.load(Ordering::SeqCst), &mut |text| {
            let _ = app.emit("ai:stream", StreamPiece { id, text });
        })
        .await
    }
    .await;
    state.streams.lock().unwrap().remove(&stream_id);
    result.map_err(AppError::Other)
}

#[tauri::command]
pub fn ai_chat_stop(state: State<'_, Arc<AiState>>, stream_id: String) {
    if let Some(stop) = state.streams.lock().unwrap().get(&stream_id) {
        stop.store(true, Ordering::SeqCst);
    }
}
