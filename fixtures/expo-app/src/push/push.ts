// Push notifications: the channel, the permission, the token on the server, and the tap.
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { Platform } from "react-native";
import { reportError } from "../crash/crash";
import { targetOf } from "./route";

type Api = <T>(path: string, options?: { method?: string; body?: unknown }) => Promise<T>;
export type PushState = "on" | "off" | "blocked";
const CHANNEL = "tasks";

// Without a handler a notification that arrives while the app is open is not shown at all.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

const stateOf = (p: Notifications.NotificationPermissionsStatus): PushState => (p.granted ? "on" : p.canAskAgain ? "off" : "blocked");

/** Android 13 shows the permission question only when the app has a channel, so the channel comes first. */
async function ensureChannel() {
  // The lint plugin does not see an enum that TypeScript re-exports.
  // eslint-disable-next-line import/namespace
  if (Platform.OS === "android") await Notifications.setNotificationChannelAsync(CHANNEL, { name: "Tasks", importance: Notifications.AndroidImportance.DEFAULT });
}

export const pushState = async (): Promise<PushState> => stateOf(await Notifications.getPermissionsAsync());

/** Call it from a control the person used, never at start: iOS asks only once. */
export async function turnOnPush(api: Api): Promise<PushState> {
  await ensureChannel();
  const state = stateOf(await Notifications.requestPermissionsAsync());
  // The person said yes, so the screen does not wait for the token: without a network Apple's service may never answer.
  // A token that cannot be fetched (offline, no Firebase file in the build) is tried again at every start.
  if (state === "on") void registerPush(api).catch(reportError);
  return state;
}

const withTimeout = <T>(work: Promise<T>, ms = 3000) =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("no answer in time")), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
const save = (api: Api, { type, data }: Notifications.DevicePushToken) => api("/push-tokens", { method: "PUT", body: { platform: type, token: data } });

/** At every start with a session, because the system may change the token at any time. */
export async function registerPush(api: Api) {
  if ((await pushState()) === "on") await save(api, await Notifications.getDevicePushTokenAsync());
}

/** Before sign-out, or the next person on this phone gets the last one's messages. */
export async function forgetPush(api: Api) {
  if ((await pushState()) !== "on") return;
  const { data } = await withTimeout(Notifications.getDevicePushTokenAsync()); // or signing out would wait forever too
  await api(`/push-tokens/${encodeURIComponent(String(data))}`, { method: "DELETE" });
  await Notifications.dismissAllNotificationsAsync();
}

/** Follow a tap, also the one that started the app. `ready`: the person is signed in and the screens are there. */
export function usePush(ready: boolean, api: Api) {
  const router = useRouter();
  const response = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!ready || !response) return;
    const target = targetOf(response.notification.request.content.data);
    Notifications.clearLastNotificationResponse(); // or the next start follows the same tap again
    if (target) router.navigate(target);
  }, [ready, response, router]);
  useEffect(() => {
    if (!ready) return;
    void registerPush(api).catch(() => {});
    // Save the token it brings. Asking for the token in here calls the listener again, and that never ends.
    let last = "";
    const sub = Notifications.addPushTokenListener((token) => {
      if (token.data === last) return;
      last = String(token.data);
      void save(api, token).catch(() => {});
    });
    return () => sub.remove();
  }, [ready, api]);
}
