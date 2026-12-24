//! API keys live in the operating system's credential store (Windows
//! Credential Manager, macOS Keychain, Linux keyring) — never in SQLite,
//! the frontend or the log. Only presence is ever reported back.

use super::Provider;

pub const SERVICE: &str = "IMUNIXX";

fn account(p: Provider) -> String {
    format!("ai.{}", p.id())
}

pub trait SecretStore: Send + Sync {
    fn get(&self, p: Provider) -> Result<Option<String>, String>;
    fn set(&self, p: Provider, secret: &str) -> Result<(), String>;
    fn delete(&self, p: Provider) -> Result<(), String>;
}

/// The real store: the `keyring` crate on the computer (Windows Credential
/// Manager, Keychain, Secret Service); on Android, VaultPlugin.kt (a key of
/// the Android Keystore encrypts each secret).
pub struct OsVault;

#[cfg(mobile)]
mod phone {
    use std::sync::{Arc, OnceLock};

    use serde::{Deserialize, Serialize};
    use tauri::plugin::{Builder, PluginHandle, TauriPlugin};
    use tauri::Wry;

    static HANDLE: OnceLock<Arc<PluginHandle<Wry>>> = OnceLock::new();

    pub fn plugin() -> TauriPlugin<Wry> {
        Builder::new("imunixx-vault")
            .setup(|_app, api| {
                let handle = api.register_android_plugin("app.imunixx.android", "VaultPlugin")?;
                let _ = HANDLE.set(Arc::new(handle));
                Ok(())
            })
            .build()
    }

    #[derive(Serialize)]
    struct Args<'a> {
        name: &'a str,
        secret: &'a str,
    }

    #[derive(Deserialize)]
    struct Found {
        #[serde(default)]
        found: bool,
        #[serde(default)]
        secret: Option<String>,
    }

    const UNAVAILABLE: &str = "O cofre do celular não abriu. Feche e abra o IMUNIXX e tente de novo.";

    fn handle() -> Result<Arc<PluginHandle<Wry>>, String> {
        HANDLE.get().cloned().ok_or_else(|| UNAVAILABLE.to_string())
    }

    // Called from async commands (never from the main thread, which the plugin needs).
    pub fn get(name: &str) -> Result<Option<String>, String> {
        let r: Found = handle()?.run_mobile_plugin("get", Args { name, secret: "" }).map_err(|e| {
            log::warn!("vault get failed: {e}");
            UNAVAILABLE.to_string()
        })?;
        Ok(if r.found { r.secret.filter(|s| !s.is_empty()) } else { None })
    }

    pub fn set(name: &str, secret: &str) -> Result<(), String> {
        handle()?.run_mobile_plugin::<serde_json::Value>("set", Args { name, secret }).map(|_| ()).map_err(|e| {
            log::warn!("vault set failed: {e}");
            "Não foi possível guardar a chave no cofre do celular. Tente de novo.".to_string()
        })
    }

    pub fn delete(name: &str) -> Result<(), String> {
        handle()?.run_mobile_plugin::<serde_json::Value>("delete", Args { name, secret: "" }).map(|_| ()).map_err(|e| {
            log::warn!("vault delete failed: {e}");
            "Não foi possível apagar a chave do cofre do celular.".to_string()
        })
    }
}

#[cfg(mobile)]
pub use phone::plugin;

#[cfg(mobile)]
impl SecretStore for OsVault {
    fn get(&self, p: Provider) -> Result<Option<String>, String> {
        phone::get(&account(p))
    }
    fn set(&self, p: Provider, secret: &str) -> Result<(), String> {
        phone::set(&account(p), secret)
    }
    fn delete(&self, p: Provider) -> Result<(), String> {
        phone::delete(&account(p))
    }
}

#[cfg(desktop)]
impl OsVault {
    fn entry(p: Provider) -> Result<keyring::Entry, String> {
        keyring::Entry::new(SERVICE, &account(p)).map_err(|e| format!("cofre do sistema indisponível: {e}"))
    }
}

#[cfg(desktop)]
impl SecretStore for OsVault {
    fn get(&self, p: Provider) -> Result<Option<String>, String> {
        match Self::entry(p)?.get_password() {
            Ok(s) => Ok(Some(s)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(format!("não foi possível ler o cofre do sistema: {e}")),
        }
    }
    fn set(&self, p: Provider, secret: &str) -> Result<(), String> {
        Self::entry(p)?
            .set_password(secret)
            .map_err(|e| format!("não foi possível gravar no cofre do sistema: {e}"))
    }
    fn delete(&self, p: Provider) -> Result<(), String> {
        match Self::entry(p)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(format!("não foi possível apagar do cofre do sistema: {e}")),
        }
    }
}

/// In-memory store for tests.
#[cfg(test)]
#[derive(Default)]
pub struct MemoryVault(std::sync::Mutex<std::collections::HashMap<&'static str, String>>);

#[cfg(test)]
impl SecretStore for MemoryVault {
    fn get(&self, p: Provider) -> Result<Option<String>, String> {
        Ok(self.0.lock().unwrap().get(p.id()).cloned())
    }
    fn set(&self, p: Provider, secret: &str) -> Result<(), String> {
        self.0.lock().unwrap().insert(p.id(), secret.to_string());
        Ok(())
    }
    fn delete(&self, p: Provider) -> Result<(), String> {
        self.0.lock().unwrap().remove(p.id());
        Ok(())
    }
}

/// Basic shape check before storing a pasted key, so a typo fails here and
/// not on the first analysis. Never echoes the key back.
pub fn check_key_shape(p: Provider, key: &str) -> Result<String, String> {
    let k = key.trim();
    if k.is_empty() {
        return Err("Cole a chave de API.".into());
    }
    if k.len() > 400 || k.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err("Isso não parece uma chave de API: confira se copiou a chave inteira e só ela.".into());
    }
    let prefix_ok = match p {
        Provider::OpenAi => k.starts_with("sk-"),
        Provider::Anthropic => k.starts_with("sk-ant-"),
        Provider::OpenRouter => k.starts_with("sk-or-"),
        Provider::Gemini => k.len() >= 30,
        Provider::Ollama => false,
    };
    if !prefix_ok {
        return Err(match p {
            Provider::OpenAi => "Chaves da OpenAI começam com sk-.".into(),
            Provider::Anthropic => "Chaves da Anthropic começam com sk-ant-.".into(),
            Provider::OpenRouter => "Chaves do OpenRouter começam com sk-or-.".into(),
            Provider::Gemini => "Essa chave do Google AI Studio parece curta demais.".into(),
            Provider::Ollama => "O Ollama roda no seu computador e não usa chave.".into(),
        });
    }
    Ok(k.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shapes() {
        assert!(check_key_shape(Provider::OpenAi, " sk-abc123 ").is_ok());
        assert!(check_key_shape(Provider::OpenAi, "abc").is_err());
        assert!(check_key_shape(Provider::Anthropic, "sk-abc").is_err());
        assert!(check_key_shape(Provider::OpenRouter, "sk-or-v1-abc").is_ok());
        assert!(check_key_shape(Provider::OpenAi, "sk-a b").is_err());
        assert!(check_key_shape(Provider::Ollama, "x").is_err());
    }

    #[test]
    fn memory_vault() {
        let v = MemoryVault::default();
        assert_eq!(v.get(Provider::OpenAi).unwrap(), None);
        v.set(Provider::OpenAi, "sk-1").unwrap();
        assert_eq!(v.get(Provider::OpenAi).unwrap().as_deref(), Some("sk-1"));
        v.delete(Provider::OpenAi).unwrap();
        v.delete(Provider::OpenAi).unwrap();
        assert_eq!(v.get(Provider::OpenAi).unwrap(), None);
    }
}
