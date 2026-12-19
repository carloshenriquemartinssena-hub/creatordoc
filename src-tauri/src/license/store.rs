//! The Microsoft Store license of this copy (Store copies only, Windows).
//!
//! The Store sells the lifetime license and runs the trial, but it is the app
//! that must stop working when the trial ends: Windows only reports the state.
//! `StoreAppLicense` answers offline from the license Windows keeps on disk.

use windows::Services::Store::StoreContext;

use super::{read_store_answer, StoreLicense};

/// Windows `DateTime` counts 100 ns ticks since 1601-01-01 UTC.
const EPOCH_1601_TO_1970_MS: i64 = 11_644_473_600_000;

fn ticks_to_ms(ticks: i64) -> i64 {
    ticks / 10_000 - EPOCH_1601_TO_1970_MS
}

/// Asks Windows for the license. Blocks: never call it on the UI thread.
pub fn query(now: i64) -> Result<StoreLicense, String> {
    let err = |e: windows::core::Error| format!("Microsoft Store: {}", e.message());
    let context = StoreContext::GetDefault().map_err(err)?;
    let license = context.GetAppLicenseAsync().map_err(err)?.join().map_err(err)?;
    let active = license.IsActive().map_err(err)?;
    let trial = license.IsTrial().map_err(err)?;
    let sku = license.SkuStoreId().map(|s| s.to_string()).unwrap_or_default();
    let ends = license.ExpirationDate().ok().map(|d| ticks_to_ms(d.UniversalTime));
    log::info!("store license: active={active} trial={trial} has_sku={} ends={ends:?}", !sku.is_empty());
    Ok(read_store_answer(active, trial, &sku, ends, now))
}

#[cfg(test)]
mod tests {
    #[test]
    fn converts_windows_time() {
        // 2027-01-01T00:00:00Z
        assert_eq!(super::ticks_to_ms(134_432_352_000_000_000), 1_798_761_600_000);
    }
}
