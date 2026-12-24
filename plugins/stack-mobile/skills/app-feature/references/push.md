# Push notifications

The code is the demo app's (`fixtures/expo-app` in the marketplace repository). In a release build it was tried with the
permission question, local notifications, and `xcrun simctl push` on an iOS simulator; on an Android emulator with local
notifications. **No message was ever sent through Apple's or Google's service**: that needs the owner's credentials.

## Decide first

| Question | Default | Choose something else when |
| --- | --- | --- |
| Which messages? | Only what the person waits for (an answer, a due task), each kind with its own switch | Marketing needs its own consent, separate from the system's question |
| Who sends? | The project's server, directly to APNs and FCM | Expo's push service saves the two integrations, but every message passes through it: list it in the data inventory first |
| What is in it? | A kind and an id; a text without names, amounts or health data | The text is on the lock screen and passes through Apple or Google |

Credentials are the owner's work: an APNs key (`.p8`) from the paid Apple developer account, and a Firebase project with
`google-services.json` for Android. Never commit the key. Without the Firebase file the Android app gets no token, and the
code below reports it and goes on.

## The form of the message

`expo-notifications` gives the app the data it finds under `body`, and nothing else. Put it there when the server sends by
itself:

```json
{ "aps": { "alert": { "title": "A task changed", "body": "Open it to see more." } }, "body": { "type": "task", "id": "<uuid>" } }
```

For FCM (HTTP v1) `data` holds strings only: `"data": { "body": "{\"type\":\"task\",\"id\":\"<uuid>\"}" }`. The iOS form was tried
on the simulator: with `type` and `id` beside `aps`, the tap opened the app and went nowhere. The Android form is read from
the library's source.

## The code

```ts file=expo-app/src/push/push.ts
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
```

```ts file=expo-app/src/push/route.ts
// Where a tapped notification leads. Its data comes from outside: it picks one of the app's own routes by type, and
// never brings a URL. No Expo import here: route.test.ts runs it in Node.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Target = { pathname: "/" } | { pathname: "/task/[id]"; params: { id: string } };

export function targetOf(data: unknown): Target | null {
  const d = data as { type?: unknown; id?: unknown } | null | undefined;
  if (d?.type === "tasks") return { pathname: "/" };
  if (d?.type === "task" && typeof d.id === "string" && UUID.test(d.id)) return { pathname: "/task/[id]", params: { id: d.id } };
  return null;
}
```

`usePush(signedIn, api)` runs once, in the root layout. `forgetPush` runs at the start of sign-out, while the session still works.

What is easy to get wrong here:
- **Asking at the first start.** iOS asks once, ever. Ask from a switch the person used, and when the answer was no, offer the
  system's settings.
- **Waiting for the token.** Without a network Apple's or Google's service may never answer, and the call has no time limit.
  A screen that waits for it looks dead after "Allow", and a sign-out that waits for it never ends. It hit the demo app too.
- **The token listener asks for the token.** Asking calls the listener again: an endless loop of requests. It hit the demo
  app's server 22,788 times in about a minute, and nothing on the screen showed it.
- **A tap that starts the app** arrives before the person's session was read. Wait until the screens are there, then follow it,
  and clear it, or the next start follows it again.
- **The tap as a command.** The data comes from outside: it chooses one of the app's own screens and changes nothing. The
  screen loads the row with the person's rights, and says so when it is gone.
- **The last person's messages.** Take the token off the server at sign-out, and let the server drop a token when another account
  registers it.

## The server's half

Store token, platform, account and the time it was last seen. A row is unique per token, not per account. Send from a job, not
from the request. Delete a token when APNs answers 410 or FCM `UNREGISTERED`. Send the same event once, and nothing at night
unless the person chose it.

## Tests the project keeps

- [ ] Known data leads to its screen; everything else (another type, a path, a URL, no id) leads nowhere.
- [ ] The token is sent once per start and once when it changes. Count the requests.
- [ ] On a device: the system's question appears after the switch, a tap opens the right row with the app open, in the background
      and closed. `simctl push` tests the iOS form without credentials.
- [ ] A token call that never answers holds up neither the settings screen nor the sign-out.
- [ ] After sign-out the server has no token of this phone.
- [ ] With the owner's credentials, on a real phone: one message through APNs and one through FCM.
