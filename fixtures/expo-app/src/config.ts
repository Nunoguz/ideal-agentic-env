// Read at build time: every EXPO_PUBLIC_ value is in the bundle, so none of them is a secret.
const url = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:4010";
if (!/^https?:\/\/[^\s]+$/.test(url)) throw new Error(`EXPO_PUBLIC_API_URL is not a URL: ${url}`);

export const config = {
  apiUrl: url.replace(/\/$/, ""),
  crashDsn: process.env.EXPO_PUBLIC_CRASH_DSN ?? "",
  // Test builds only: a screen that breaks the app on purpose and schedules a local notification.
  debugTools: process.env.EXPO_PUBLIC_DEBUG_TOOLS === "1",
};
