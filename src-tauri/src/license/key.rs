//! License keys: `IMX1.<payload>.<signature>`, both parts base64url.
//!
//! - The payload is JSON:
//!   `{"v":1,"p":"imunixx","t":"lifetime","n":name,"e":email,"o":order,"s":platform,"i":issued_ms}`.
//! - The signature is RSASSA-PKCS1-v1_5 with SHA-256 over the ASCII text
//!   `IMX1.<payload>`, exactly as it appears in the key.
//!
//! The same format is produced by the seller's tools in `tools/licenca/`:
//! the Google Apps Script that answers sales webhooks and the manual page.

use ring::signature::{UnparsedPublicKey, RSA_PKCS1_2048_8192_SHA256};
use serde::Deserialize;

pub const PREFIX: &str = "IMX1";

/// The seller's public key (SubjectPublicKeyInfo, base64), made with
/// `tools/licenca/gerar-chaves.html`. Empty until the seller makes one; the
/// release workflow refuses to publish without it.
pub const PUBLIC_KEY_SPKI_B64: &str = include_str!("../../license/public-key.txt");

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LicenseKey {
    pub name: String,
    pub email: String,
    pub order: String,
    pub platform: String,
    pub issued_at: i64,
}

#[derive(Deserialize)]
struct Payload {
    v: u32,
    p: String,
    t: String,
    #[serde(default)]
    n: String,
    #[serde(default)]
    e: String,
    #[serde(default)]
    o: String,
    #[serde(default)]
    s: String,
    #[serde(default)]
    i: i64,
}

/// Decodes base64 or base64url, with or without padding.
pub fn b64_decode(s: &str) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(s.len() * 3 / 4);
    let (mut acc, mut bits) = (0u32, 0u32);
    for c in s.bytes() {
        let v = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' | b'-' => 62,
            b'/' | b'_' => 63,
            b'=' => continue,
            _ => return None,
        };
        acc = (acc << 6) | v as u32;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((acc >> bits) as u8);
            acc &= (1 << bits) - 1;
        }
    }
    Some(out)
}

/// One DER element: (tag, content, rest).
fn der(input: &[u8]) -> Option<(u8, &[u8], &[u8])> {
    let (&tag, rest) = input.split_first()?;
    let (&first, mut rest) = rest.split_first()?;
    let len = if first < 0x80 {
        first as usize
    } else {
        let n = (first & 0x7f) as usize;
        if n == 0 || n > 4 || rest.len() < n {
            return None;
        }
        let len = rest[..n].iter().fold(0usize, |a, &b| (a << 8) | b as usize);
        rest = &rest[n..];
        len
    };
    (rest.len() >= len).then(|| (tag, &rest[..len], &rest[len..]))
}

/// The RSAPublicKey (PKCS#1) inside a SubjectPublicKeyInfo, which is what
/// `ring` verifies with.
pub fn spki_to_pkcs1(spki: &[u8]) -> Option<Vec<u8>> {
    const RSA_OID: &[u8] = &[0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01];
    let (0x30, seq, _) = der(spki)? else { return None };
    let (0x30, alg, rest) = der(seq)? else { return None };
    let (0x06, oid, _) = der(alg)? else { return None };
    if oid != RSA_OID {
        return None;
    }
    let (0x03, bits, _) = der(rest)? else { return None };
    let (&unused, key) = bits.split_first()?;
    (unused == 0).then(|| key.to_vec())
}

/// The built-in public key, or None when the build has none.
pub fn builtin_public_key() -> Option<Vec<u8>> {
    let text: String = PUBLIC_KEY_SPKI_B64.chars().filter(|c| !c.is_whitespace()).collect();
    if text.is_empty() {
        return None;
    }
    spki_to_pkcs1(&b64_decode(&text)?)
}

const INVALID: &str = "Esta chave não é válida. Confira se copiou a chave inteira, do IMX1 até o fim.";

/// Checks a pasted key. `public_key` is PKCS#1 DER.
pub fn verify(text: &str, public_key: &[u8]) -> Result<LicenseKey, String> {
    let key: String = text.chars().filter(|c| !c.is_whitespace() && *c != '"' && *c != '\'').collect();
    if key.is_empty() {
        return Err("Cole a chave que chegou no seu e-mail.".into());
    }
    if key.len() > 4096 {
        return Err(INVALID.into());
    }
    let mut parts = key.split('.');
    let (Some(prefix), Some(payload), Some(sig), None) = (parts.next(), parts.next(), parts.next(), parts.next()) else {
        return Err(INVALID.into());
    };
    if !prefix.eq_ignore_ascii_case(PREFIX) {
        return Err(INVALID.into());
    }
    let signed = format!("{prefix}.{payload}");
    let sig = b64_decode(sig).ok_or(INVALID)?;
    UnparsedPublicKey::new(&RSA_PKCS1_2048_8192_SHA256, public_key)
        .verify(signed.as_bytes(), &sig)
        .map_err(|_| INVALID.to_string())?;
    let json = b64_decode(payload).ok_or(INVALID)?;
    let p: Payload = serde_json::from_slice(&json).map_err(|_| INVALID.to_string())?;
    if p.v != 1 || p.p != "imunixx" {
        return Err(INVALID.into());
    }
    if p.t != "lifetime" {
        return Err("Esta chave é de um tipo que esta versão do IMUNIXX não reconhece. Atualize o app.".into());
    }
    Ok(LicenseKey { name: p.n.trim().to_string(), email: p.e.trim().to_string(), order: p.o, platform: p.s, issued_at: p.i })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builtin_key_when_present_is_readable() {
        // An empty file is allowed in development builds; a key that is there
        // must decode, or no bought license could ever be activated.
        if PUBLIC_KEY_SPKI_B64.trim().is_empty() {
            return;
        }
        let key = builtin_public_key().expect("src-tauri/license/public-key.txt is not a readable SPKI key");
        assert!(key.len() > 256, "the built-in key is shorter than RSA-2048");
    }

    // Test key pair and keys made by tools/licenca (see fixtures/README.md).
    // The private half exists only to make these fixtures; it signs nothing real.
    const TEST_SPKI: &str = include_str!("fixtures/test-public-key.txt");
    const FROM_PAGE: &str = include_str!("fixtures/key-from-page.txt");
    const FROM_SCRIPT: &str = include_str!("fixtures/key-from-apps-script.txt");
    const OTHER_SIGNER: &str = include_str!("fixtures/key-other-signer.txt");

    fn test_key() -> Vec<u8> {
        let t: String = TEST_SPKI.chars().filter(|c| !c.is_whitespace()).collect();
        spki_to_pkcs1(&b64_decode(&t).unwrap()).unwrap()
    }

    #[test]
    fn accepts_keys_from_both_tools() {
        let k = verify(FROM_PAGE, &test_key()).unwrap();
        assert_eq!(k.name, "Maria Teste");
        assert_eq!(k.email, "maria@example.com");
        assert_eq!(k.platform, "manual");
        let k = verify(FROM_SCRIPT, &test_key()).unwrap();
        assert_eq!(k.name, "João da Silva");
        assert_eq!(k.platform, "hotmart");
        assert_eq!(k.order, "HP123456789");
    }

    #[test]
    fn survives_how_people_paste() {
        let wrapped: String = FROM_PAGE.trim().chars().collect::<Vec<_>>().chunks(60).map(|c| c.iter().collect::<String>()).collect::<Vec<_>>().join("\n  ");
        assert!(verify(&format!("  \"{wrapped}\"  "), &test_key()).is_ok());
    }

    #[test]
    fn refuses_forged_or_broken_keys() {
        let key = test_key();
        assert!(verify(OTHER_SIGNER, &key).is_err());
        let good = FROM_PAGE.trim();
        let (head, sig) = good.rsplit_once('.').unwrap();
        // Same signature, payload changed (another name).
        let forged_payload = head.replacen("IMX1.e", "IMX1.f", 1);
        assert!(verify(&format!("{forged_payload}.{sig}"), &key).is_err());
        assert!(verify(&format!("{head}.AAAA"), &key).is_err());
        assert!(verify("IMX1.abc", &key).is_err());
        assert!(verify("", &key).is_err());
        assert!(verify("sk-qualquer-coisa", &key).is_err());
    }

    #[test]
    fn reads_the_rsa_key_inside_spki() {
        assert!(spki_to_pkcs1(&[0x30, 0x00]).is_none());
        let k = test_key();
        assert_eq!(k[0], 0x30);
    }
}
