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
