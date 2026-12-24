---
name: app-feature
description: Build a feature of a React Native or Expo app that must survive real phones and networks, with reviewed code and tests - sign-in and sessions (Keychain, refresh tokens), offline data and sync (SQLite, outbox), push notifications (permission, token, tap), crash and error reporting (Sentry protocol, no personal data). Use when asked to add, change or review one of these in a mobile app.
---

# Build an app feature

| Topic | Read |
| --- | --- |
| Sign-in, staying signed in, sign-out, tokens, API client | `references/sign-in.md` |
| Work without a network, local data, sync, conflicts | `references/offline-sync.md` |
| Push and local notifications, what a tap opens | `references/push.md` |
| Crash and error reports, error screens | `references/crash-reports.md` |

The four fit together: a session that ends wipes the offline data and takes the push token off the server.

1. **Look first.** Find what the app has: the library, the storage, the navigation guards, the ADRs. Extend it; replace a
   working mechanism only when it breaks a rule of the reference, and say which one.
2. **Decide.** Fill in the reference's decision table with the owner. Ask only what the code does not answer. Record the
   result as an ADR, and update the data inventory and the threat model (governance).
3. **Check the server's half.** Each reference says what the API must do. If it does not, that is part of the work
   (`service-feature` of the backend's stack plugin).
4. **Build** with the reference's code. Add native modules with `npx expo install` after asking. A new native module needs a
   new build, so an over-the-air update cannot deliver it.
5. **Test.** Write each test of the reference's list that applies (`test`), then the journey (`e2e-flow`) in a release build on
   iOS and on Android. These features fail in the places that Jest replaces.
6. **Report** which tests exist, on which platforms the journey ran, and what still needs a real account, credential or phone.
