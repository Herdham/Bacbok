use crate::validate::Channel;

// The ONE place that sends codes out. Returns true if the code was handed off.
// Dev mode just prints it in the terminal so you can test without an SMS/email provider.
// Later we plug in a real SMS service and an email service here, nothing else changes.
pub async fn send_code(dev_mode: bool, channel: Channel, to: &str, code: &str) -> bool {
    if dev_mode {
        tracing::warn!("DEV MODE >>> {} code for {} is {}", channel.as_str(), to, code);
        return true;
    }
    tracing::error!("No delivery provider configured for {}", channel.as_str());
    false
}
