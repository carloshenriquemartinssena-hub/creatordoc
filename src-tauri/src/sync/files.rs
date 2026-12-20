//! What sync keeps in the user's hidden app folder on Google Drive. Each
//! device only ever writes its own files, so two devices never race on one:
//!
//!   imx1-c-<device>-<n>.json.gz   changes, the device's n-th batch
//!   imx1-s-<device>-<n>.json.gz   every row, as that device had them after batch n
//!   imx1-d-<device>.json          the device's name, for the list of devices

use std::collections::BTreeMap;
use std::io::{Read, Write};

use serde::{Deserialize, Serialize};

use super::engine::Row;

pub const FORMAT: u32 = 1;
const PREFIX_CHANGES: &str = "imx1-c-";
const PREFIX_SNAPSHOT: &str = "imx1-s-";
const PREFIX_DEVICE: &str = "imx1-d-";
const GZ: &str = ".json.gz";
/// Larger files are refused rather than unpacked (a damaged or foreign file).
const MAX_UNPACKED: u64 = 256 * 1024 * 1024;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Changes,
    Snapshot,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Name {
    Batch { kind: Kind, device: String, n: u64 },
    Device { device: String },
}

pub fn batch_name(kind: Kind, device: &str, n: u64) -> String {
    let p = if kind == Kind::Changes { PREFIX_CHANGES } else { PREFIX_SNAPSHOT };
    format!("{p}{device}-{n:010}{GZ}")
}

pub fn device_name(device: &str) -> String {
    format!("{PREFIX_DEVICE}{device}.json")
}

fn valid_device(d: &str) -> bool {
    !d.is_empty() && d.len() <= 64 && d.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

pub fn parse(name: &str) -> Option<Name> {
    if let Some(d) = name.strip_prefix(PREFIX_DEVICE).and_then(|r| r.strip_suffix(".json")) {
        return valid_device(d).then(|| Name::Device { device: d.to_string() });
    }
    let (kind, rest) = if let Some(r) = name.strip_prefix(PREFIX_CHANGES) {
        (Kind::Changes, r)
    } else {
        (Kind::Snapshot, name.strip_prefix(PREFIX_SNAPSHOT)?)
    };
    let rest = rest.strip_suffix(GZ)?;
    let (device, n) = rest.rsplit_once('-')?;
    if n.len() != 10 || !valid_device(device) {
        return None;
    }
    Some(Name::Batch { kind, device: device.to_string(), n: n.parse().ok()? })
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Item {
    pub t: String,
    pub r: Row,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Batch {
    pub format: u32,
    /// Schema version of the device that wrote it: a newer one waits for an update here.
    pub schema: i64,
    pub device: String,
    pub n: u64,
    pub created_at: i64,
    /// Snapshots only: the last batch of each device they include.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub covers: BTreeMap<String, u64>,
    pub rows: Vec<Item>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DeviceInfo {
    pub name: String,
    pub platform: String,
    pub app_version: String,
    pub last_sync_at: i64,
}

pub fn pack(batch: &Batch) -> Result<Vec<u8>, String> {
    let json = serde_json::to_vec(batch).map_err(|e| e.to_string())?;
    let mut gz = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::default());
    gz.write_all(&json).map_err(|e| e.to_string())?;
    gz.finish().map_err(|e| e.to_string())
}

pub fn unpack(bytes: &[u8]) -> Result<Batch, String> {
    let mut json = Vec::new();
    flate2::read::GzDecoder::new(bytes)
        .take(MAX_UNPACKED + 1)
        .read_to_end(&mut json)
        .map_err(|e| format!("arquivo de sincronização ilegível: {e}"))?;
    if json.len() as u64 > MAX_UNPACKED {
        return Err("arquivo de sincronização grande demais".into());
    }
    let b: Batch = serde_json::from_slice(&json).map_err(|e| format!("arquivo de sincronização ilegível: {e}"))?;
    if b.format != FORMAT {
        return Err(format!("formato de sincronização {} desconhecido", b.format));
    }
    Ok(b)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_round_trip() {
        let d = "0193f6a2-7c1e-7b55-9a1d-0c2f3e4d5a6b";
        let n = batch_name(Kind::Changes, d, 42);
        assert_eq!(n, format!("imx1-c-{d}-0000000042.json.gz"));
        assert_eq!(parse(&n), Some(Name::Batch { kind: Kind::Changes, device: d.into(), n: 42 }));
        assert_eq!(parse(&batch_name(Kind::Snapshot, d, 7)), Some(Name::Batch { kind: Kind::Snapshot, device: d.into(), n: 7 }));
        assert_eq!(parse(&device_name(d)), Some(Name::Device { device: d.into() }));
        assert_eq!(parse("imx1-c-x-12.json.gz"), None);
        assert_eq!(parse("imx1-c-../x-0000000001.json.gz"), None);
        assert_eq!(parse("outra-coisa.txt"), None);
    }

    #[test]
    fn pack_round_trip() {
        let mut r = Row::new();
        r.insert("id".into(), "01".into());
        r.insert("title".into(), "Ação".into());
        let b = Batch { format: FORMAT, schema: 8, device: "a".into(), n: 1, created_at: 5, covers: BTreeMap::new(), rows: vec![Item { t: "ideas".into(), r }] };
        let back = unpack(&pack(&b).unwrap()).unwrap();
        assert_eq!(back.rows[0].r.get("title").unwrap(), "Ação");
        assert!(unpack(b"not gzip").is_err());
    }
}
