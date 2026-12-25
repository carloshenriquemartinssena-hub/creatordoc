//! Sync between the user's devices through the hidden app folder of their own
//! Google Drive (docs/adr/0016-sincronizacao.md). No server of ours: the files
//! go from the app to the user's Drive and back.

pub mod blobs;
pub mod engine;
pub mod files;
pub mod identity;
pub mod remote;
pub mod run;
pub mod drive;
pub mod google;
pub mod service;
#[cfg(mobile)]
pub mod android;
