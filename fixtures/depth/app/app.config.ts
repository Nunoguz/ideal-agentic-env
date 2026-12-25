import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "Pebble",
  slug: "fixture-depth-app",
  version: "1.0.0",
  orientation: "default",
  icon: "./assets/icon.png",
  ios: { bundleIdentifier: "dev.example.pebble", supportsTablet: true, config: { usesNonExemptEncryption: false } },
  android: { package: "dev.example.pebble", adaptiveIcon: { foregroundImage: "./assets/icon.png", backgroundColor: "#1d2433" } },
  plugins: [
    "expo-status-bar",
    // WebGPU needs Android 8 (API 26); Expo's own minimum is 24. R8 is on, because that is what the store gets.
    ["expo-build-properties", { android: { minSdkVersion: 26, enableMinifyInReleaseBuilds: true, enableShrinkResourcesInReleaseBuilds: true } }],
  ],
  experiments: { reactCompiler: true },
};

export default config;
