# Store submission checklist

Check each item before a store build is submitted. Report each one as done, not applicable or open.

## Both stores

- **Version:** `version` is bumped and the build number is higher than the last uploaded build.
- **Account deletion:** an app that lets users create an account lets them delete it in the app, and the store listing links to a web page for deletion requests (Play requires the link).
- **Sign in for review:** a working demo account (seeded test data) and its instructions are in the review notes.
- **Permissions:** every permission the app requests is used by a feature in this build. Unused ones are removed from the config.
- **Data inventory:** the governance data inventory matches what this build collects and sends, including analytics, crash reporting and advertising SDKs.
- **Age rating:** the rating questionnaire matches the content (user-generated content, chat, gambling-like mechanics, ads).
- **Screenshots and listing:** screenshots show the current UI on the required device sizes; the listing text makes no claim the app does not support.
- **Release notes:** short, user-facing, no internal names or personal data.

## iOS (App Store Connect)

- **Privacy manifest** (`ios.privacyManifests` in `app.config.ts`): required-reason APIs and collected data types are declared, and the third-party SDKs ship their own manifests.
- **App Privacy labels** in App Store Connect match the privacy manifest and the data inventory.
- **Purpose strings:** every permission has an `ios.infoPlist` description that says why the app needs it.
- **Encryption:** `ITSAppUsesNonExemptEncryption` is set, so each upload does not stop at the export compliance question.
- **Sign in with Apple** is offered when the app offers another third-party sign-in that requires it.

## Android (Play Console)

- **Data safety form** matches what the app collects and shares, and whether data is encrypted in transit and deletable.
- **Target API level** meets Play's current requirement.
- **Permissions declarations:** sensitive permissions (location in the background, SMS, call log, all files) have their declaration form, or are removed.
- **App signing:** Play App Signing is on; the upload key is stored in EAS credentials, never in the repository.

## After submission

- Use a phased release (App Store) or a staged rollout (Play) for a production build when the team agrees.
- Watch crash reporting for the new version before widening the rollout.
