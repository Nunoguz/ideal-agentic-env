import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "Moss Lantern",
  slug: "fixture-game-app",
  version: "1.0.0",
  orientation: "default",
  backgroundColor: "#0b1512",
  icon: "./assets/icon.png",
  ios: { bundleIdentifier: "dev.example.mosslantern", supportsTablet: true, config: { usesNonExemptEncryption: false } },
  android: {
    package: "dev.example.mosslantern",
    adaptiveIcon: { foregroundImage: "./assets/icon.png", backgroundColor: "#0b1512" },
    // The game loads nothing, so the app does not even ask for the network. Expo's template asks for all of these.
    blockedPermissions: ["android.permission.INTERNET", "android.permission.READ_EXTERNAL_STORAGE", "android.permission.WRITE_EXTERNAL_STORAGE", "android.permission.SYSTEM_ALERT_WINDOW"],
  },
  plugins: ["expo-status-bar", "expo-sqlite", "expo-asset", ["expo-splash-screen", { image: "./assets/icon.png", imageWidth: 120, backgroundColor: "#0b1512" }]],
  experiments: { reactCompiler: true },
};

export default config;
