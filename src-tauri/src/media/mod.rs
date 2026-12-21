//! The person's own files on the phone (docs/ANDROID.md, "Arquivos no celular").
//!
//! The Android file picker hands back `content://` addresses, not paths. The
//! app keeps the address and a lasting read permission for it, never a copy,
//! exactly as the computer keeps a path. The address is stored with the file's
//! name after a `#` (`content://…/document/123#Meu%20video.mp4`): content
//! addresses never carry a raw `#`, and the name is what the screens show.
//!
//! Images the app makes (carousel slides) go to the phone's gallery, in the
//! album Pictures/IMUNIXX, through MediaStore (MediaPlugin.kt).

#[cfg(mobile)]
pub mod android;

/// The content address of a stored path, without the name; None for a path
/// of the computer.
pub fn content_uri(path: &str) -> Option<&str> {
    path.starts_with("content://").then(|| path.split('#').next().unwrap_or(path))
}

/// The stored form: the address, then the name after `#`.
#[cfg_attr(not(mobile), allow(dead_code))]
pub fn with_name(uri: &str, name: &str) -> String {
    let uri = uri.split('#').next().unwrap_or(uri);
    let name = name.trim();
    if name.is_empty() {
        uri.to_string()
    } else {
        format!("{uri}#{}", crate::ai::oauth::encode(name))
    }
}

/// The MIME type of an image by its name, for the ones a slide can use.
pub fn image_mime(name: &str) -> Option<&'static str> {
    let ext = name.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase());
    match ext.as_deref() {
        Some("png") => Some("image/png"),
        Some("jpg") | Some("jpeg") => Some("image/jpeg"),
        Some("webp") => Some("image/webp"),
        Some("gif") => Some("image/gif"),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn content_addresses_keep_their_name_apart() {
        let stored = with_name("content://com.android.providers.media.documents/document/video%3A12", "Meu vídeo #1.mp4");
        assert_eq!(stored, "content://com.android.providers.media.documents/document/video%3A12#Meu%20v%C3%ADdeo%20%231.mp4");
        assert_eq!(content_uri(&stored), Some("content://com.android.providers.media.documents/document/video%3A12"));
        assert_eq!(content_uri("C:\\Videos\\a#b.mp4"), None);
        assert_eq!(content_uri("/home/x/a.mp4"), None);
        assert_eq!(with_name("content://x/1", "  "), "content://x/1");
        assert_eq!(with_name("content://x/1#old", "novo.png"), "content://x/1#novo.png");
    }

    #[test]
    fn image_types() {
        assert_eq!(image_mime("Capa.JPG"), Some("image/jpeg"));
        assert_eq!(image_mime("a.webp"), Some("image/webp"));
        assert_eq!(image_mime("a.svg"), None);
        assert_eq!(image_mime("semextensao"), None);
    }
}
