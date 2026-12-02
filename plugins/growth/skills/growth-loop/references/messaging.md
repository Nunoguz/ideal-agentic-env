# Lifecycle email and push

Sender requirements re-checked on 2026-12-02 (support.google.com/a/answer/81126; senders.yahooinc.com/best-practices).

## Consent and preferences

- Consent where the law requires it (marketing email in the EU and UK), recorded with time and source in the data
  inventory.
- A preference centre: channels, topics, frequency, quiet hours. Unsubscribing from one topic does not unsubscribe from
  transactional mail.
- Frequency caps per user across all channels; quiet hours in the user's time zone.

## Email deliverability

- SPF, DKIM (2048-bit keys recommended) and DMARC (`p=none` is enough to start), with the From domain aligned.
- One-click unsubscribe (RFC 8058: `List-Unsubscribe` and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`) on
  marketing mail; honour it within two days.
- Spam rate under 0.3% at Gmail and Yahoo (Gmail recommends under 0.1%). Gmail's bulk rules apply above 5,000 messages a
  day.
- Separate transactional and marketing streams (subdomains or IPs).

## Push

Ask in context after value; respect the OS settings; deep-link each push to the screen it is about; never send personal
data in the push payload preview.

## Measure

Opens are unreliable; measure the action the message is for, and the guardrails: unsubscribes, spam complaints, push
opt-outs, uninstalls.
