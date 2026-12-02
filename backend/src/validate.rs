use serde::Deserialize;

// The two ways to register. The frontend sends "phone" or "email".
#[derive(Clone, Copy, PartialEq, Eq, Debug, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Channel {
    Phone,
    Email,
}

impl Channel {
    pub fn as_str(&self) -> &'static str {
        match self {
            Channel::Phone => "phone",
            Channel::Email => "email",
        }
    }
}

// Cleans the input into ONE canonical form, or returns None if it is invalid.
// This matters: "+234 801-234 5678" and "+2348012345678" must be the same account.
pub fn normalize(channel: Channel, raw: &str) -> Option<String> {
    match channel {
        Channel::Phone => normalize_phone(raw),
        Channel::Email => normalize_email(raw),
    }
}

// Phone: must start with + and country code (E.164), 8-15 digits, no leading 0.
fn normalize_phone(raw: &str) -> Option<String> {
    let cleaned: String = raw
        .chars()
        .filter(|c| !matches!(c, ' ' | '-' | '(' | ')' | '.'))
        .collect();
    let digits = cleaned.strip_prefix('+')?;
    let ok = (8..=15).contains(&digits.len())
        && digits.chars().all(|c| c.is_ascii_digit())
        && !digits.starts_with('0');
    ok.then(|| format!("+{digits}"))
}

// Email: trimmed, lowercased, and a basic shape check (real proof is the code we send).
fn normalize_email(raw: &str) -> Option<String> {
    let email = raw.trim().to_lowercase();
    if email.len() > 254 || email.contains(char::is_whitespace) {
        return None;
    }
    let (local, domain) = email.split_once('@')?;
    let ok = !local.is_empty()
        && !domain.contains('@')
        && domain.contains('.')
        && !domain.starts_with('.')
        && !domain.ends_with('.');
    ok.then_some(email)
}
