# Native builds on this computer

A build that runs without Metro is the honest one: release mode, the bundle inside, R8 on. It needs no signing certificate on a simulator or emulator, no store account and no EAS. Proven with Expo SDK 58, React Native 0.88, Xcode 27 and Android platform 37.

## Before the first build: what it downloads

Read this list to the user, with sizes, and ask. **Gradle does not ask**: with accepted licences it installs a missing JDK and missing SDK parts on its own.

| Part | Where it is said | Size, about |
| --- | --- | --- |
| Node packages | `package-lock.json` | 750 MB on disk |
| CocoaPods (iOS) | `pod --version` | the tool 25 MB, then the pods |
| JDK 17 (Android). React Native's Gradle plugin wants exactly 17, whatever `java` is | `/usr/libexec/java_home -V`, `~/.gradle/jdks` | 190 MB |
| SDK platform, build tools, NDK, CMake (Android) | the versions that `./gradlew` prints under `ExpoRootProject`; `ls $ANDROID_HOME/{platforms,build-tools,ndk,cmake}` | 1 GB, most of it the NDK |

To make Gradle stop instead of download, add `-Pandroid.builder.sdkDownload=false -Porg.gradle.java.installations.auto-download=false`. A module that names no build tools asks for the Android plugin's own default version, so a second version may be missing although the app's is there.

## Build

```bash
npx expo prebuild                      # writes ios/ and android/ from app.config.ts; both are git-ignored
cd ios && LANG=en_US.UTF-8 pod install # pod fails on a locale that is not UTF-8
xcodebuild -workspace <App>.xcworkspace -scheme <App> -configuration Release -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath build build
xcrun simctl install <udid> build/Build/Products/Release-iphonesimulator/<App>.app
```

```bash
cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a   # x86_64 on an Intel computer
adb -s <serial> install -r app/build/outputs/apk/release/app-release.apk
```

- `EXPO_PUBLIC_*` values are read while the bundle is made: set them in the shell that builds, and build again after a change.
- Keep the simulator's default signing. With `CODE_SIGNING_ALLOWED=NO` the app has no entitlements, and the Keychain refuses it.
- The template signs the Android release build with the debug key. Such an APK is for the emulator only.
- Changed native code or config: `npx expo prebuild --clean` first. Changed JavaScript only: build again, it takes seconds.

## An API on the same computer

- iOS simulator: `http://localhost:<port>` works, also in release mode (`NSAllowsLocalNetworking` in the template).
- Android emulator: run `adb -s <serial> reverse tcp:<port> tcp:<port>`, then `localhost` works there too. A release build refuses plain http: allow it for **test builds only**, with `expo-build-properties` (`android.usesCleartextTraffic`) behind an environment variable in `app.config.ts`.

## What a build finds that Expo Go and Jest do not

- Which screen a signed-out start opens. With `Stack.Protected`, a screen outside every guard can come before the sign-in screen.
- An error while a screen renders ends a release build. Export an `ErrorBoundary` from the root layout.
- `userInterfaceStyle` does nothing on Android without `expo-system-ui`; `prebuild` says so.
- `@sentry/react-native` stops the build when it cannot upload source maps: set its plugin's `disableAutoUpload` for builds without a token.
