# OWASP MASVS 2.1.0 for an Expo or React Native app

The 24 controls in short, in our words. The official text is at <https://mas.owasp.org/MASVS/> (CC BY-SA 4.0). "Build" means that
`mobile-release-check` reads it from the built app. For native apps the questions are the same and the places differ.

| Control | Question | Where to look |
| --- | --- | --- |
| STORAGE-1 | Is sensitive data stored safely? | `expo-secure-store` for tokens. The key of an encrypted database is there too, never in the code |
| STORAGE-2 | Does it leak? | Logs, crash reports (`beforeSend`), analytics, backup (build), keyboard suggestions, notifications on the lock screen, the app switcher |
| CRYPTO-1 | Current algorithms, used correctly? | No own cryptography. `expo-crypto` for random values, never `Math.random()` |
| CRYPTO-2 | Are keys handled well? | Made on the device, kept in the Keystore or Keychain, none in the bundle (build) |
| AUTH-1 | Safe sign-in protocol? | OAuth with PKCE in the system browser (`expo-auth-session`), no client secret, short access tokens |
| AUTH-2 | Is biometric sign-in bound to a key? | `requireAuthentication` of `expo-secure-store`. A boolean from `expo-local-authentication` alone can be bypassed |
| AUTH-3 | Do sensitive actions ask again? | Payment, a new address, deleting the account: checked on the server |
| NETWORK-1 | Is all traffic encrypted? | Build: cleartext and user certificates. Also WebSocket (`wss:`) and update addresses |
| NETWORK-2 | Are own hosts pinned? | Only for a named threat, with a second pin and a plan for the change |
| PLATFORM-1 | Can other apps and links misuse it? | Build: exported components. Deep link parameters; intents and pasteboard |
| PLATFORM-2 | Are web views safe? | `originWhitelist`, `onShouldStartLoadWithRequest`, `allowFileAccess`, `onMessage` checks the sender |
| PLATFORM-3 | Does the screen show too much? | Masked fields, `expo-screen-capture` for codes and health or bank data, overlay attacks |
| CODE-1 | Is an up-to-date system required? | `minSdkVersion`, `deploymentTarget` |
| CODE-2 | Can old versions be forced to update? | A minimum version that the API answers, with a screen in the app |
| CODE-3 | Are the libraries free of known holes? | governance's dependency gate; native SDKs in `Podfile.lock` and Gradle |
| CODE-4 | Is all input validated? | Answers of the API, links, push payloads, files, QR codes: parsed with a schema |
| RESILIENCE-1 | Is the platform's integrity checked? | Play Integrity or App Attest, judged on the server; only for a named threat |
| RESILIENCE-2 | Is tampering noticed? | The same, plus code signing for `expo-updates` |
| RESILIENCE-3 | Is static analysis made harder? | R8, no source maps in the package (build) |
| RESILIENCE-4 | Is dynamic analysis made harder? | Not debuggable (build). More only for a named threat |
| PRIVACY-1 | Does it ask for no more than it needs? | Permissions (build), asked at the moment of use; pickers in place of full photo access |
| PRIVACY-2 | Are people not identifiable without need? | No advertising id, no device fingerprint, random ids per installation |
| PRIVACY-3 | Does it say what it collects? | The privacy policy, `PrivacyInfo.xcprivacy`, Play's data safety form, all three alike |
| PRIVACY-4 | Can people control their data? | Consent that can be withdrawn; deleting the account inside the app |
