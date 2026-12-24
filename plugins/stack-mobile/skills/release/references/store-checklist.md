# Store submission checklist

Check each item before a store build is submitted. Report each one as done, not applicable or open. `scripts/store-check.mjs` checks what the app config shows (target API, minimum iOS, Xcode image, restricted permissions, purpose strings) and holds the dated store rules with their official pages; this list has the rest.

## Both stores

- **Version:** `version` is bumped and the build number is higher than the last uploaded build.
- **Account deletion:** an app that lets users create an account lets them delete it in the app, and the store listing links to a web page for deletion requests (Play requires the link).
- **Sign in for review:** a working demo account (seeded test data) and its instructions are in the review notes.
- **Permissions:** every permission the app requests is used by a feature in this build. Unused ones are removed from the config.
- **Data inventory:** the governance data inventory matches what this build collects and sends, including analytics, crash reporting and advertising SDKs.
- **Age rating:** the rating questionnaires match this build: user content, messaging and chat, social features, shared location, advertising, loot boxes and simulated gambling, health topics, dating, and age assurance. A new feature of this kind means new answers before the build goes out.
- **Trader status** is declared in both consoles. Without it Play and the App Store restrict distribution; the account owner answers this, never you.
- **User-generated content** (posts, comments, chat, profile pictures, shared AI output): the user accepts terms that forbid objectionable content before the first post; every item and every user can be reported and blocked in the app; someone answers reports; the app filters content and shows contact information. An app with direct messages needs at least blocking.
- **Screenshots and listing:** screenshots show the current UI on the required device sizes; the listing text makes no claim the app does not support.
- **Release notes:** short, user-facing, no internal names or personal data.

## iOS (App Store Connect)

- **Privacy manifest** (`ios.privacyManifests` in `app.config.ts`): required-reason APIs and collected data types are declared, and the third-party SDKs ship their own manifests.
- **App Privacy labels** in App Store Connect match the privacy manifest and the data inventory.
- **Purpose strings:** every permission has an `ios.infoPlist` description that says what this app does with the access, not the library's default text.
- **Encryption:** `ITSAppUsesNonExemptEncryption` is set, so each upload does not stop at the export compliance question.
- **Sign in with Apple** is offered when the app offers another third-party sign-in that requires it.

## Android (Play Console)

- **Data safety form** matches what the app collects and shares, and whether data is encrypted in transit and deletable.
- **Permissions declarations:** each permission that `store-check.mjs` names has an accepted declaration, or is blocked with `android.blockedPermissions`. A library can add one. Review of a declaration can take weeks: send it before the release week.
- **16 KB memory pages:** App bundle explorer in Play Console shows whether every native library supports them. An old native module is the usual cause when one does not.
- **Technical quality:** memory use in Android vitals is below Play's thresholds, and release builds are optimized with R8 (`android.enableMinifyInReleaseBuilds` in `expo-build-properties`). Test the release build after turning R8 on: it can remove code that is reached by reflection.
- **App signing:** Play App Signing is on; the upload key is stored in EAS credentials, never in the repository.

## After submission

- Use a phased release (App Store) or a staged rollout (Play) for a production build when the team agrees.
- Watch crash reporting for the new version before widening the rollout.
