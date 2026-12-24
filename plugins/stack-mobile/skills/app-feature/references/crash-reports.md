# Crash and error reports

The code is the demo app's (`fixtures/expo-app` in the marketplace repository), with `@sentry/react-native` 8. In release builds
on an iOS simulator and an Android emulator, a JavaScript error, a broken screen and a native crash arrived at a local
receiver, and the reports were searched for the personal data that the errors contained. No real server was used.

## Decide first

| Question | Default | Choose something else when |
| --- | --- | --- |
| Where do reports go? | A server the project runs that speaks Sentry's protocol (GlitchTip, self-hosted Sentry): only the address changes | A hosted service: a processor of personal data, often abroad, often paid. The owner decides |
| What is sent? | Errors and crashes | Traces, sessions, screen recordings and screenshots each need a reason; a recording shows everything the person sees |
| Is consent needed? | Ask governance's data inventory and the project's legal basis | |

## The code

```ts file=expo-app/src/crash/crash.ts
// Crash reports to a server that speaks Sentry's protocol. The address (DSN) picks it: a self-hosted GlitchTip or Sentry,
// or a paid service. Without an address nothing is collected or sent.
import * as Sentry from "@sentry/react-native";
import { config } from "../config";
import { scrub } from "./scrub";

export const crashReports = Boolean(config.crashDsn) && !__DEV__;

export function startCrashReports() {
  if (!crashReports) return;
  Sentry.init({
    dsn: config.crashDsn,
    sendDefaultPii: false,
    // Errors only: no traces, no session replay, no screenshot or view tree of what the person saw.
    tracesSampleRate: 0,
    enableAutoSessionTracking: false, // would send one message per app start, with an id of the installation
    attachScreenshot: false,
    attachViewHierarchy: false,
    // These two see JavaScript events only. A native crash is written and sent by the native SDK, so nothing personal
    // may ever be put into the scope (setUser, setContext, setTag): there is no second chance to remove it.
    beforeSend: (event) => scrub(event),
    beforeBreadcrumb: (crumb) => (crumb.category === "console" ? null : scrub(crumb)),
  });
}

/** An error the app handled but the team should know about. */
export const reportError = (err: unknown) => void (crashReports && Sentry.captureException(err));
/** The error boundary and touch tracking around the root component. */
export const withCrashReports = Sentry.wrap;
export const crashNative = Sentry.nativeCrash;
```

```ts file=expo-app/src/crash/scrub.ts
// What leaves the phone with an error report. No Sentry import here: scrub.test.ts runs it in Node.
const RULES: [RegExp, string][] = [
  [/\b(?:Bearer|Basic)\s+[\w.~+/=-]+/gi, "[credential]"],
  [/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, "[token]"],
  [/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]"],
  [/(https?:\/\/[^\s?#"']+)[?#][^\s"']*/g, "$1"], // a query may hold a search, a name or a token
  [/\b\d(?:[ -]?\d){8,18}\b/g, "[number]"], // a phone, card or account number
];
const DROP = /^(password|token|secret|authorization|cookie|cookies|email|phone|body|data|query_string|headers|extra)$/i;

// The app's own identifiers. The release has the form of an email (`dev.example.app@1.0.0+1`), and without it the server
// cannot match a report with its source maps.
const KEEP = /^(release|dist|event_id|debug_meta|sdk|modules)$/;

export const scrubText = (text: string) => RULES.reduce((t, [re, to]) => t.replace(re, to), text);

/** A copy of a report without personal data: known keys are dropped, every other text is cleaned. */
export function scrub<T>(value: T, depth = 0): T {
  if (typeof value === "string") return scrubText(value) as T;
  if (value === null || typeof value !== "object" || depth > 12) return value;
  if (Array.isArray(value)) return value.map((v) => scrub(v, depth + 1)) as T;
  return Object.fromEntries(Object.entries(value).filter(([k]) => !DROP.test(k)).map(([k, v]) => [k, depth === 0 && KEEP.test(k) ? v : scrub(v, depth + 1)])) as T;
}
```

```tsx file=expo-app/src/ui/broken.tsx
import type { ErrorBoundaryProps } from "expo-router";
import { useEffect } from "react";
import { ScrollView, Text } from "react-native";
import { reportError } from "../crash/crash";
import { Button } from "./controls";
import { space, type, useTheme } from "./theme";

/** What a person sees in place of a screen that failed. Without it, the error ends the app, and its report may be lost. */
export function Broken({ error, retry }: ErrorBoundaryProps) {
  const c = useTheme();
  useEffect(() => reportError(error), [error]);
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: space.l, gap: space.m }}>
      <Text testID="broken-title" accessibilityRole="header" style={[type.title, { color: c.text }]}>This screen has a problem</Text>
      <Text style={[type.body, { color: c.muted }]}>Your tasks are still on this phone.</Text>
      <Button label="Try again" testID="broken-retry" onPress={() => void retry()} />
    </ScrollView>
  );
}
```

The root layout calls `startCrashReports()` before anything else, exports `Broken` as `ErrorBoundary`, and exports its
component through `withCrashReports`.

What is easy to get wrong here:
- **`beforeSend` does not see native crashes.** The native SDK writes and sends those. So never put a name, an address or an
  account into `setUser`, `setContext` or a tag. Titles of screens are in them too: no personal data in a title.
- **A cleaner that is too eager.** The release (`dev.example.app@1.0.0+1`) looks like an email address. Without it the server
  cannot find the source maps, and every report is unreadable.
- **A broken screen without a boundary.** In a release build the app closed, and only the crash that followed was reported, not
  the error that caused it.
- **Session tracking is on by default** and sends a message at every start, with an id of the installation.
- **Reports in development** are noise: `__DEV__` turns them off.

## The build

- The config plugin wants to upload source maps, and the build stops without a token. Set `disableAutoUpload` for builds without
  `SENTRY_AUTH_TOKEN`, as in the demo's `app.config.ts`. The token is a build secret, never an `EXPO_PUBLIC_` value.
- Without uploaded source maps a JavaScript report names positions in the bundle, not lines of code. Upload them for every release
  and every over-the-air update.
- The address (DSN) is public by design: anybody can send reports to it. Limit the rate on the server.

## Tests the project keeps

- [ ] The cleaner removes addresses, tokens, queries and long numbers at any depth, and keeps the release.
- [ ] A screen that fails shows a message with "try again", and the report arrives.
- [ ] On a device, in a release build: an error in a handler, a broken screen and a native crash, each with made-up personal data in
      it. The reports arrive after the next start, and a text search finds none of it. The buttons for this exist in test
      builds only.
- [ ] Without an address nothing is sent.
