//! HTTP clients for the few requests the Rust core makes (Google Drive, AI
//! providers, the Android update check).
//!
//! reqwest checks certificates with rustls-platform-verifier, which on Android
//! must first be handed the JVM by a Kotlin component; without it the first
//! HTTPS request aborts the app ("Expect rustls-platform-verifier to be
//! initialized"). On Android the client trusts Mozilla's root certificates
//! (webpki-root-certs) instead. Computers keep the system's own verifier, so
//! certificates the user's system trusts keep working there.

use std::time::Duration;

/// A builder with the TLS stack the app ships (ring) and the right
/// certificate roots for the platform.
pub fn builder() -> reqwest::ClientBuilder {
    if rustls::crypto::CryptoProvider::get_default().is_none() {
        #[allow(deprecated)]
        let _ = rustls::crypto::ring::default_provider().install_default();
    }
    let b = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(20))
        .user_agent(concat!("IMUNIXX/", env!("CARGO_PKG_VERSION")));
    if cfg!(target_os = "android") {
        b.tls_certs_only(bundled_roots())
    } else {
        b
    }
}

/// Mozilla's root certificates, compiled into the app.
pub fn bundled_roots() -> Vec<reqwest::Certificate> {
    webpki_root_certs::TLS_SERVER_ROOT_CERTS
        .iter()
        .filter_map(|der| reqwest::Certificate::from_der(der.as_ref()).ok())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bundled_roots_are_all_read() {
        let roots = bundled_roots();
        assert_eq!(roots.len(), webpki_root_certs::TLS_SERVER_ROOT_CERTS.len());
        assert!(roots.len() > 100);
    }

    #[test]
    fn a_client_with_only_the_bundled_roots_builds_without_the_platform_verifier() {
        // The Android configuration, built here: it must not reach the platform verifier.
        if rustls::crypto::CryptoProvider::get_default().is_none() {
            #[allow(deprecated)]
            let _ = rustls::crypto::ring::default_provider().install_default();
        }
        reqwest::Client::builder().tls_certs_only(bundled_roots()).build().unwrap();
        builder().build().unwrap();
    }
}
