use base64::{Engine, engine::general_purpose::STANDARD};
use serde_json::Value;

pub const STATE_LIMIT: usize = 1024 * 1024;
pub const APPEARANCE_LIMIT: usize = 4 * STATE_LIMIT;
pub const BACKGROUND_LIMIT: usize = 15 * STATE_LIMIT;
const PNG: &[u8] = b"\x89PNG\r\n\x1a\n";

pub fn valid_appearance(value: &Value) -> bool {
    if !value.is_object() {
        return false;
    }
    if let Some(faces) = value.get("faces") {
        for key in ["normal", "closed", "talking", "loud"] {
            let Some(colors) = faces[key].as_array() else {
                return false;
            };
            if colors.len() != 64
                || !colors.iter().all(|c| {
                    c.as_str().is_some_and(|s| {
                        s.len() == 7
                            && s.starts_with('#')
                            && s[1..].bytes().all(|b| b.is_ascii_hexdigit())
                    })
                })
            {
                return false;
            }
        }
    }
    if value
        .get("armMode")
        .is_some_and(|v| !matches!(v.as_str(), Some("auto" | "classic" | "slim")))
        || value
            .get("skinLabel")
            .is_some_and(|v| !v.as_str().is_some_and(|s| s.encode_utf16().count() <= 80))
    {
        return false;
    }
    let kind = value.get("skinKind").and_then(Value::as_str).unwrap_or(
        if value["skinDataUrl"].is_null() {
            "default"
        } else {
            "custom"
        },
    );
    match kind {
        "default" | "placeholder" => value["skinDataUrl"].is_null(),
        "custom" => value["skinDataUrl"]
            .as_str()
            .and_then(|url| url.strip_prefix("data:image/png;base64,"))
            .and_then(|encoded| STANDARD.decode(encoded).ok())
            .is_some_and(|png| {
                if !(24..=2 * STATE_LIMIT).contains(&png.len())
                    || !png.starts_with(PNG)
                    || &png[12..16] != b"IHDR"
                {
                    return false;
                }
                let width = u32::from_be_bytes(png[16..20].try_into().unwrap());
                let height = u32::from_be_bytes(png[20..24].try_into().unwrap());
                (64..=1024).contains(&width)
                    && width.is_multiple_of(64)
                    && (height == width || height == width / 2)
            }),
        _ => false,
    }
}

pub fn background_type(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(PNG) {
        Some("image/png")
    } else if bytes.starts_with(&[0xff, 0xd8, 0xff]) {
        Some("image/jpeg")
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        Some("image/gif")
    } else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
        Some("image/webp")
    } else if bytes.get(4..8) == Some(b"ftyp")
        && bytes
            .get(8..12)
            .is_some_and(|b| b == b"avif" || b == b"avis")
    {
        Some("image/avif")
    } else if bytes.get(4..8) == Some(b"ftyp") {
        Some("video/mp4")
    } else if bytes.starts_with(&[0x1a, 0x45, 0xdf, 0xa3]) {
        Some("video/webm")
    } else {
        None
    }
}
