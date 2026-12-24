import type { ExpoConfig } from "expo/config";

// A test build talks to the API on the developer's machine over plain http. A production build never may.
const testBuild = process.env.EXPO_PUBLIC_DEBUG_TOOLS === "1";

const config: ExpoConfig = {
  name: "Task Demo",
  slug: "fixture-expo-app",
  version: "1.0.0",
  scheme: "taskdemo",
  orientation: "default",
  userInterfaceStyle: "automatic",
  icon: "./assets/icon.png",
  ios: { bundleIdentifier: "dev.example.taskdemo", supportsTablet: true, config: { usesNonExemptEncryption: false } },
  android: {
    package: "dev.example.taskdemo",
    adaptiveIcon: { foregroundImage: "./assets/icon.png", backgroundColor: "#175cd3" },
    // Expo's template asks for these; appsec's mobile-release-check found them in the built app.
    blockedPermissions: ["android.permission.READ_EXTERNAL_STORAGE", "android.permission.WRITE_EXTERNAL_STORAGE", "android.permission.SYSTEM_ALERT_WINDOW"],
  },
  runtimeVersion: { policy: "fingerprint" },
  plugins: [
    "expo-router",
    "expo-status-bar",
    ["expo-splash-screen", { image: "./assets/icon.png", imageWidth: 120, backgroundColor: "#ffffff", dark: { backgroundColor: "#0c111d" } }],
    "expo-secure-store",
    "expo-sqlite",
    ["expo-notifications", { defaultChannel: "tasks", color: "#175cd3" }],
    ["@sentry/react-native", { disableAutoUpload: !process.env.SENTRY_AUTH_TOKEN }],
    ...(testBuild ? ([["expo-build-properties", { android: { usesCleartextTraffic: true } }]] as [string, unknown][]) : []),
  ],
  experiments: { typedRoutes: true, reactCompiler: true },
};

export default config;
