import { SplashScreen, Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { api, start, useSession, useSync } from "../app-state";
import { config } from "../config";
import { reportError, startCrashReports, withCrashReports } from "../crash/crash";
import { usePush } from "../push/push";
import { useTheme } from "../ui/theme";

export { Broken as ErrorBoundary } from "../ui/broken"; // for every screen below

startCrashReports(); // before anything else can fail
void SplashScreen.preventAutoHideAsync();

function Root() {
  const status = useSession();
  const c = useTheme();
  const signedIn = status === "signedIn";
  useEffect(() => void start().catch(reportError), []);
  useEffect(() => void (status !== "loading" && SplashScreen.hide()), [status]);
  useSync(signedIn);
  usePush(signedIn, api);
  if (status === "loading") return null; // the splash screen is still there
  return (
    <>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerStyle: { backgroundColor: c.bg }, headerTintColor: c.text, contentStyle: { backgroundColor: c.bg } }}>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="index" options={{ title: "Tasks" }} />
          <Stack.Screen name="task/[id]" options={{ title: "Task" }} />
          <Stack.Screen name="settings" options={{ title: "Settings" }} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        </Stack.Protected>
        {/* Signed in too: with a second screen open to everybody, the router may start on it instead of the sign-in. */}
        <Stack.Protected guard={signedIn && config.debugTools}>
          <Stack.Screen name="debug" options={{ title: "Debug" }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}

export default withCrashReports(Root);
