//! "Apoie o IMUNIXX": a Pix code the product owner saved in GitHub
//! (IMUNIXX_PIX_CODE) and baked into the build, shown as a QR code and as the
//! whole "Pix copia e cola" text. The money goes straight from the person's bank
//! app to the owner's account: no server, no payment data in the app.

use qrcode::{render::svg, EcLevel, QrCode};
use serde::Serialize;

/// The code as saved in GitHub, if any. Pasting often adds line breaks or
/// spaces at the ends; spaces inside belong to the code (the receiver's name).
fn clean(raw: &str) -> String {
    let s: String = raw.chars().filter(|c| *c != '\n' && *c != '\r').collect();
    let quotes: &[char] = &['"', '\'', '“', '”'];
    s.trim().trim_matches(quotes).trim().to_string()
}

fn built_in() -> Option<String> {
    option_env!("IMUNIXX_PIX_CODE").map(clean).filter(|s| !s.is_empty())
}

/// CRC16-CCITT (poly 0x1021, start 0xFFFF), as the Pix BR Code uses (field 63).
fn crc16(data: &[u8]) -> u16 {
    let mut crc: u16 = 0xFFFF;
    for &b in data {
        crc ^= (b as u16) << 8;
        for _ in 0..8 {
            crc = if crc & 0x8000 != 0 { (crc << 1) ^ 0x1021 } else { crc << 1 };
        }
    }
    crc
}

/// A static or dynamic Pix "copia e cola": a BR Code that names the Pix
/// arrangement and ends with a valid checksum. Anything else is not shown, so a
/// bad paste never becomes a QR code that the bank refuses.
pub fn is_pix_code(code: &str) -> bool {
    // Some banks keep accents in the receiver's name or city; the checksum is
    // then over the UTF-8 bytes (or, rarely, Latin-1).
    if code.len() < 30 || code.len() > 1024 || !code.starts_with("000201") {
        return false;
    }
    if !code.to_ascii_lowercase().contains("br.gov.bcb.pix") {
        return false;
    }
    if !code.is_char_boundary(code.len() - 4) {
        return false;
    }
    let (body, crc) = code.split_at(code.len() - 4);
    if !body.ends_with("6304") {
        return false;
    }
    let Ok(want) = u16::from_str_radix(crc, 16) else { return false };
    let latin1: Option<Vec<u8>> = body.chars().map(|c| u8::try_from(c as u32).ok()).collect();
    want == crc16(body.as_bytes()) || latin1.is_some_and(|b| want == crc16(&b))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Donation {
    /// The whole "Pix copia e cola" text.
    code: String,
    /// The same code as a QR code (SVG, dark on light, with its quiet zone).
    qr_svg: String,
}

fn qr_svg(code: &str) -> Option<String> {
    let qr = QrCode::with_error_correction_level(code.as_bytes(), EcLevel::M).ok()?;
    Some(
        qr.render::<svg::Color>()
            .min_dimensions(240, 240)
            .dark_color(svg::Color("#000000"))
            .light_color(svg::Color("#ffffff"))
            .build(),
    )
}

/// The donation code of this build, or nothing when none was saved (the
/// "Apoie" button is then hidden).
#[tauri::command]
pub fn donation_pix() -> Option<Donation> {
    let code = built_in().filter(|c| is_pix_code(c))?;
    let qr_svg = qr_svg(&code)?;
    Some(Donation { code, qr_svg })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The example in the Banco Central's BR Code manual.
    const BCB_EXAMPLE: &str = "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D";

    #[test]
    fn accepts_a_valid_pix_code() {
        assert!(is_pix_code(BCB_EXAMPLE));
        assert!(qr_svg(BCB_EXAMPLE).unwrap().starts_with("<?xml"));
    }

    #[test]
    fn keeps_the_spaces_inside_the_code() {
        let pasted = format!("  {}\r\n", &BCB_EXAMPLE[..60]) + &BCB_EXAMPLE[60..] + "\n";
        assert_eq!(clean(&pasted), BCB_EXAMPLE);
    }

    #[test]
    fn accepts_accents_and_surrounding_quotes() {
        let body = "00020126330014br.gov.bcb.pix0111123456789015204000053039865802BR5913José da Silva6009São Paulo62070503***6304";
        let code = format!("{body}{:04X}", crc16(body.as_bytes()));
        assert!(is_pix_code(&code));
        assert_eq!(clean(&format!("\"{code}\"\n")), code);
    }

    #[test]
    fn refuses_anything_else() {
        let bad_crc = BCB_EXAMPLE.replace("1D3D", "1D3E");
        assert!(!is_pix_code(&bad_crc));
        assert!(!is_pix_code(&BCB_EXAMPLE.replace("Fulano", "Ciclano")));
        assert!(!is_pix_code("https://example.com"));
        assert!(!is_pix_code(""));
    }
}
