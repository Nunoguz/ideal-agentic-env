// Error reports to a server that speaks Sentry's protocol: a self-hosted GlitchTip or Sentry, or a paid service. The
// address (DSN) picks it. Without an address nothing is loaded, collected or sent.
import { ApiError } from "./api.ts";
import { scrub } from "./scrub.ts";

export interface ReportOptions {
  dsn: string | undefined;
  release: string;
  /** A path of this site that the web server passes on to the error server. */
  tunnel?: string;
}
const MAX_PER_PAGE = 20; // an error in a loop must not send thousands
const MAX_WAITING = 20;

let send: ((error: unknown) => void) | null = null;
let waiting: unknown[] | null = null;

/** Answers of the API that the screen already explains are not defects of the page. */
const expected = (error: unknown) =>
  (error instanceof ApiError && error.code !== "contract" && error.status < 500) || (error instanceof DOMException && error.name === "AbortError");

/** An error the app handled but the team should know about. Does nothing when reports are off. */
export function reportError(error: unknown) {
  if (expected(error)) return;
  if (send) send(error);
  else if (waiting && waiting.length < MAX_WAITING) waiting.push(error);
}

/** Call it first in the entry file. The SDK (about 30 KB) loads after the page; errors until then are kept and sent. */
export async function startErrorReports({ dsn, release, tunnel = "/error-reports" }: ReportOptions) {
  if (!dsn) return;
  waiting = [];
  const early = (e: ErrorEvent | PromiseRejectionEvent) => reportError("reason" in e ? e.reason : (e.error ?? e.message));
  addEventListener("error", early);
  addEventListener("unhandledrejection", early);
  const stop = () => {
    removeEventListener("error", early);
    removeEventListener("unhandledrejection", early);
  };
  try {
    // Take the two names here. `const Sentry = await import(…)` puts the whole SDK with its screen recorder into the bundle.
    const { init, captureException } = await import("@sentry/browser");
    let sent = 0;
    init({
      dsn,
      release,
      tunnel,
      dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
      // Errors only. BrowserSession would send a message per page view, CultureContext the language and time zone.
      integrations: (all) => all.filter((i) => i.name !== "BrowserSession" && i.name !== "CultureContext"),
      denyUrls: [/^(?:chrome|moz|safari-web)-extension:/],
      ignoreErrors: [/^ResizeObserver loop/],
      beforeBreadcrumb: (crumb) => (crumb.category === "console" ? null : scrub(crumb)),
      beforeSend(event, hint) {
        if (expected(hint.originalException) || ++sent > MAX_PER_PAGE) return null;
        // `scrub` drops every header. The browser's name is needed, the page we came from is not.
        const clean = scrub(event);
        return { ...clean, request: { ...clean.request, headers: { "User-Agent": navigator.userAgent } } };
      },
    });
    send = (error) => void captureException(error);
    stop();
    for (const error of waiting) send(error);
  } catch {
    stop(); // offline or blocked: the app works without reports
  }
  waiting = null;
}
