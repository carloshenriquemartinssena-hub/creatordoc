//! Google sign-in on Android through Google Identity Services (the
//! AuthorizationClient of Play services), in GoogleAuthPlugin.kt. Google
//! issues a short-lived token each time it is asked and remembers the user's
//! consent, so the app stores no token on the phone.
//! https://developer.android.com/identity/authorization

use std::sync::Arc;

use serde::{Deserialize, Serialize};
use tauri::plugin::{Builder, PluginHandle, TauriPlugin};
use tauri::{AppHandle, Manager, Runtime, Wry};

use super::remote::SyncError;

struct GoogleAuth<R: Runtime>(Arc<PluginHandle<R>>);

pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("imunixx-google")
        .setup(|app, api| {
            let handle = api.register_android_plugin("app.imunixx.android", "GoogleAuthPlugin")?;
            app.manage(GoogleAuth(Arc::new(handle)));
            Ok(())
        })
        .build()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Args {
    interactive: bool,
    account: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Answer {
    access_token: String,
}

/// A Drive token. `interactive` lets Google show its account and consent sheet;
/// without it a missing consent is reported instead of interrupting the user.
pub async fn token(app: &AppHandle, interactive: bool, account: Option<String>) -> Result<String, SyncError> {
    let handle = app
        .try_state::<GoogleAuth<Wry>>()
        .ok_or_else(|| SyncError::Other("O login do Google não está disponível neste aparelho.".into()))?
        .0
        .clone();
    let answer = tauri::async_runtime::spawn_blocking(move || handle.run_mobile_plugin::<Answer>("authorize", Args { interactive, account }))
        .await
        .map_err(|e| SyncError::Other(e.to_string()))?;
    match answer {
        Ok(a) if !a.access_token.is_empty() => Ok(a.access_token),
        Ok(_) => Err(SyncError::Other("O Google não devolveu o acesso. Tente de novo.".into())),
        Err(e) => {
            let m = e.to_string();
            Err(if m.contains("consent_required") {
                SyncError::Auth("Toque em Conectar para autorizar o Google Drive de novo.".into())
            } else if m.contains("cancelled") {
                SyncError::Other("O login do Google foi cancelado.".into())
            } else if m.contains("network") || m.contains("7:") {
                SyncError::Offline("Sem conexão com o Google. Confira a internet.".into())
            } else {
                log::warn!("google authorization failed: {m}");
                SyncError::Other("O Google não autorizou o acesso. Confira se o Google Play Services está atualizado e tente de novo.".into())
            })
        }
    }
}
