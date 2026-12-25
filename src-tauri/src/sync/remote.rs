//! Where the sync files live. The real one is the hidden app folder of the
//! user's Google Drive (drive.rs); tests use one in memory.

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RemoteFile {
    pub id: String,
    pub name: String,
    /// Last change, epoch ms (0 when unknown).
    pub modified: i64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SyncError {
    /// The sign-in is gone or was revoked: the user has to connect again.
    Auth(String),
    /// No connection, or Google did not answer: try again later.
    Offline(String),
    Other(String),
}

impl SyncError {
    pub fn message(&self) -> &str {
        match self {
            SyncError::Auth(m) | SyncError::Offline(m) | SyncError::Other(m) => m,
        }
    }
    pub fn code(&self) -> &'static str {
        match self {
            SyncError::Auth(_) => "auth",
            SyncError::Offline(_) => "offline",
            SyncError::Other(_) => "other",
        }
    }
}

impl From<crate::error::AppError> for SyncError {
    fn from(e: crate::error::AppError) -> Self {
        SyncError::Other(e.to_string())
    }
}

#[allow(async_fn_in_trait)]
pub trait Remote {
    async fn list(&self) -> Result<Vec<RemoteFile>, SyncError>;
    async fn download(&self, id: &str) -> Result<Vec<u8>, SyncError>;
    /// Creates a file and returns its id.
    async fn create(&self, name: &str, bytes: Vec<u8>) -> Result<String, SyncError>;
    /// Replaces the content of a file of this device.
    async fn replace(&self, id: &str, bytes: Vec<u8>) -> Result<(), SyncError>;
    async fn delete(&self, id: &str) -> Result<(), SyncError>;
    /// Creates a file from one on disk, in pieces (a video can be large).
    async fn upload_path(&self, name: &str, path: &std::path::Path, size: u64) -> Result<String, SyncError>;
    /// Writes a file of `size` bytes to `dest`, in pieces.
    async fn download_to(&self, id: &str, size: u64, dest: &std::path::Path) -> Result<(), SyncError>;
}

#[cfg(test)]
pub mod memory {
    use super::*;
    use std::sync::Mutex;

    /// A folder shared by the test "devices".
    #[derive(Default)]
    pub struct MemoryRemote {
        files: Mutex<Vec<(RemoteFile, Vec<u8>)>>,
        next: Mutex<u64>,
        pub fail: Mutex<Option<SyncError>>,
    }

    impl MemoryRemote {
        pub fn names(&self) -> Vec<String> {
            let mut v: Vec<String> = self.files.lock().unwrap().iter().map(|(f, _)| f.name.clone()).collect();
            v.sort();
            v
        }
        fn check(&self) -> Result<(), SyncError> {
            match self.fail.lock().unwrap().clone() {
                Some(e) => Err(e),
                None => Ok(()),
            }
        }
    }

    impl Remote for MemoryRemote {
        async fn list(&self) -> Result<Vec<RemoteFile>, SyncError> {
            self.check()?;
            Ok(self.files.lock().unwrap().iter().map(|(f, _)| f.clone()).collect())
        }
        async fn download(&self, id: &str) -> Result<Vec<u8>, SyncError> {
            self.check()?;
            self.files
                .lock()
                .unwrap()
                .iter()
                .find(|(f, _)| f.id == id)
                .map(|(_, b)| b.clone())
                .ok_or_else(|| SyncError::Other("arquivo sumiu".into()))
        }
        async fn create(&self, name: &str, bytes: Vec<u8>) -> Result<String, SyncError> {
            self.check()?;
            let mut n = self.next.lock().unwrap();
            *n += 1;
            let id = format!("f{n}");
            self.files.lock().unwrap().push((RemoteFile { id: id.clone(), name: name.into(), modified: *n as i64 }, bytes));
            Ok(id)
        }
        async fn replace(&self, id: &str, bytes: Vec<u8>) -> Result<(), SyncError> {
            self.check()?;
            let mut n = self.next.lock().unwrap();
            *n += 1;
            let mut files = self.files.lock().unwrap();
            let f = files.iter_mut().find(|(f, _)| f.id == id).ok_or_else(|| SyncError::Other("arquivo sumiu".into()))?;
            f.0.modified = *n as i64;
            f.1 = bytes;
            Ok(())
        }
        async fn delete(&self, id: &str) -> Result<(), SyncError> {
            self.check()?;
            self.files.lock().unwrap().retain(|(f, _)| f.id != id);
            Ok(())
        }
        async fn upload_path(&self, name: &str, path: &std::path::Path, _size: u64) -> Result<String, SyncError> {
            let bytes = std::fs::read(path).map_err(|e| SyncError::Other(e.to_string()))?;
            self.create(name, bytes).await
        }
        async fn download_to(&self, id: &str, _size: u64, dest: &std::path::Path) -> Result<(), SyncError> {
            let bytes = self.download(id).await?;
            std::fs::write(dest, bytes).map_err(|e| SyncError::Other(e.to_string()))
        }
    }
}
