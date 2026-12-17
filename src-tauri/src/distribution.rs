//! How this copy was installed: by our own installer (NSIS/MSI, updated by the
//! in-app updater) or by the Microsoft Store (MSIX, updated by the Store).
//!
//! A Store copy runs from `...\WindowsApps\<PackageFullName>\`. Windows
//! silently redirects its writes to AppData into a private folder that File
//! Explorer cannot see at the original path, so "Mostrar na pasta" would open
//! nothing. The Store copy therefore keeps its data in the package's own
//! `LocalState` folder, a real path that Explorer shows (ADR 0007).

use std::path::{Component, Path, PathBuf};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Distribution {
    Direct,
    Store,
}

impl Distribution {
    pub fn as_str(self) -> &'static str {
        match self {
            Distribution::Direct => "direct",
            Distribution::Store => "store",
        }
    }
}

/// Package family name ("Name_PublisherId") from the folder the executable
/// runs in, or None when it is not inside `WindowsApps`.
///
/// A package full name is `Name_Version_Arch_ResourceId_PublisherId`; the
/// identity name cannot contain "_", and the resource id is usually empty.
pub fn package_family_name(exe: &Path) -> Option<String> {
    let mut parts = exe.components().filter_map(|c| match c {
        Component::Normal(s) => s.to_str(),
        _ => None,
    });
    parts.find(|p| p.eq_ignore_ascii_case("WindowsApps"))?;
    let full = parts.next()?;
    let fields: Vec<&str> = full.split('_').collect();
    if fields.len() != 5 || fields[0].is_empty() || fields[4].is_empty() {
        return None;
    }
    Some(format!("{}_{}", fields[0], fields[4]))
}

/// Where a Store copy keeps its data: `%LOCALAPPDATA%\Packages\<family>\LocalState`.
/// None when the app is not packaged or Windows has not created that folder,
/// in which case the normal data folder is used.
pub fn store_data_dir(exe: &Path, local_app_data: &Path) -> Option<PathBuf> {
    let family = package_family_name(exe)?;
    let dir = local_app_data.join("Packages").join(family).join("LocalState");
    dir.is_dir().then_some(dir)
}

/// Decides the data folder and the distribution of this run.
pub fn detect(default_data_dir: PathBuf) -> (PathBuf, Distribution) {
    let exe = std::env::current_exe().ok();
    let local = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);
    match (exe, local) {
        (Some(exe), Some(local)) => match store_data_dir(&exe, &local) {
            Some(dir) => (dir, Distribution::Store),
            None => (default_data_dir, Distribution::Direct),
        },
        _ => (default_data_dir, Distribution::Direct),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn p(s: &str) -> PathBuf {
        // Tests run on Linux too: build the path from its parts.
        s.split('\\').collect()
    }

    #[test]
    fn reads_the_family_name_of_a_store_install() {
        let exe = p(r"C:\Program Files\WindowsApps\12345CarlosSena.CreatorDoc_0.2.0.0_x64__8wekyb3d8bbwe\CreatorDoc.exe");
        assert_eq!(package_family_name(&exe).as_deref(), Some("12345CarlosSena.CreatorDoc_8wekyb3d8bbwe"));
    }

    #[test]
    fn ordinary_installs_are_not_packaged() {
        for s in [
            r"C:\Users\ana\AppData\Local\CreatorDoc\CreatorDoc.exe",
            r"C:\Program Files\CreatorDoc\CreatorDoc.exe",
            r"C:\Program Files\WindowsApps\CreatorDoc.exe",
            r"C:\Program Files\WindowsApps\not_a_package\CreatorDoc.exe",
        ] {
            assert_eq!(package_family_name(&p(s)), None, "{s}");
        }
    }

    #[test]
    fn uses_local_state_only_when_windows_created_it() {
        let tmp = tempfile::tempdir().unwrap();
        let exe = p(r"C:\Program Files\WindowsApps\Pub.CreatorDoc_0.2.0.0_x64__abc123\CreatorDoc.exe");
        assert_eq!(store_data_dir(&exe, tmp.path()), None);
        let state = tmp.path().join("Packages").join("Pub.CreatorDoc_abc123").join("LocalState");
        std::fs::create_dir_all(&state).unwrap();
        assert_eq!(store_data_dir(&exe, tmp.path()), Some(state));
    }
}
