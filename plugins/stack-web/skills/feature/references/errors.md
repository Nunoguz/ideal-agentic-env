# Errors people meet: a boundary and reports

The code is `fixtures/node-next/apps/web` in the marketplace repository, with `@sentry/browser` 10. Its built app ran in Chromium,
WebKit and Firefox: errors that contained personal data arrived at a local receiver, and the reports were searched for it. No real
error server was used.

## Decide first

| Question | Default | Choose something else when |
| --- | --- | --- |
| Where do reports go? | A server the project runs that speaks Sentry's protocol (GlitchTip, self-hosted Sentry): only the address changes | A hosted service: a processor of personal data, often abroad, often paid. The owner decides, and governance's data inventory gets a row |
| How do they get there? | Through a path of this site that the web server passes on. No other host in the CSP, and blockers leave it alone | |
| What is sent? | Errors | Traces, sessions and screen recordings each need a reason; a recording shows everything the person sees and types |
| Which errors? | Defects: exceptions, 5xx, an answer that breaks the contract | Not what the screen already explains: offline, 401, 403, a refused field |

No error server at all is better than one nobody reads. Name who looks at it, and when.

## Pitfalls that give no error

- **The page's address goes along** with every report, and with it the search, the name or the token in its query. So does the
  console: a `console.log(user)` becomes part of the next report.
- **A cleaner that is too eager.** A release such as `web@1.0.0` looks like an email address. Changed, the server finds no source map.
- **Errors before the SDK is loaded** are the ones that leave a white page. Listen from the first line and send them later.
- **`const Sentry = await import("@sentry/browser")`** puts everything into the bundle, the screen recorder too: 146 KB instead of
  29 KB (gzip). Take the names in the same statement.
- **Defaults of the SDK:** a message per page view (`BrowserSession`), and cookies, headers and query parameters unless
  `dataCollection` says no.
- **An error in a loop** sends a report per round. Cap it per page.
- **No boundary:** React then removes the whole page. One around each part that can fail alone, one around the rest. A boundary does
  not see errors of event handlers and promises; the window's listeners do.
- **Two errors in the same moment:** the SDK reports only the first one. Do not read "one report" as "one defect".

## The code

```ts file=node-next/apps/web/src/error-reports.ts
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
```

```ts file=node-next/apps/web/src/scrub.ts
// What leaves the browser with an error report.
const RULES: [RegExp, string][] = [
  [/\b(?:Bearer|Basic)\s+[\w.~+/=-]+/gi, "[credential]"],
  [/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, "[token]"],
  [/[\w.+-]+(?:@|%40)[\w-]+\.[\w.-]+/gi, "[email]"],
  [/((?:https?:\/)?\/[^\s?#"']+)[?#][^\s"']*/g, "$1"], // a query may hold a search, a name or a token
  [/\b\d(?:[ -]?\d){8,18}\b/g, "[number]"], // a phone, card or account number
];
const DROP = /^(password|token|secret|authorization|cookie|cookies|email|phone|body|data|query_string|headers|extra)$/i;

// The app's own identifiers. A release may look like an email (`web@1.0.0`), and without it the server cannot match a
// report with its source maps. `sdkProcessingMetadata` is not sent; the SDK takes the release for the message's header from it.
const KEEP = /^(release|dist|event_id|debug_meta|sdk|modules|sdkProcessingMetadata)$/;

export const scrubText = (text: string) => RULES.reduce((t, [re, to]) => t.replace(re, to), text);

/** A copy of a report without personal data: known keys are dropped, every other text is cleaned. */
export function scrub<T>(value: T, depth = 0): T {
  if (typeof value === "string") return scrubText(value) as T;
  if (value === null || typeof value !== "object" || depth > 12) return value;
  if (Array.isArray(value)) return value.map((v) => scrub(v, depth + 1)) as T;
  return Object.fromEntries(Object.entries(value).filter(([k]) => !DROP.test(k)).map(([k, v]) => [k, depth === 0 && KEEP.test(k) ? v : scrub(v, depth + 1)])) as T;
}
```

```tsx file=node-next/apps/web/src/error-boundary.tsx
import { Component, type ReactNode } from "react";
import { reportError } from "./error-reports.ts";

/** What a person sees in place of a part that failed. Without a boundary React removes the whole page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch(error: unknown) {
    reportError(error);
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section role="alert">
        <h2>This part of the page has a problem</h2>
        <p>
          The rest of the page still works. <button onClick={() => this.setState({ failed: false })}>Try again</button>
        </p>
      </section>
    );
  }
}
```

- The entry file calls `startErrorReports({ dsn: import.meta.env.VITE_ERROR_DSN, release: import.meta.env.VITE_RELEASE })` before it
  renders. Without an address nothing is loaded.
- **Next.js:** call it in `instrumentation-client.ts` with `NEXT_PUBLIC_` names; `error.tsx` and `global-error.tsx` are the boundaries and
  call `reportError`. Errors on the server are the server's own logs and traces (`onRequestError` in `instrumentation.ts`).
- **Vue and Nuxt:** `app.config.errorHandler` and `onErrorCaptured`, in Nuxt a client plugin and `<NuxtErrorBoundary>`.

## The path on the web server

The address (DSN) is public by design. The path passes on to one fixed project, never to a host named in the request, and has a
size and a rate limit. With Caddy (not tried against a real error server):

```text
handle /error-reports {
	request_body {
		max_size 200KB
	}
	rewrite * /api/<project id>/envelope/?sentry_version=7&sentry_key=<public key>
	reverse_proxy <error server>:8000
}
```

The error server then sees the address of the proxy. If it passes `X-Forwarded-For` on, switch off the storing of addresses there.

## Source maps

Without them a report names a column in a minified file. With them in the public folder everybody can read the source.

1. Build with hidden maps (`build.sourcemap: "hidden"` in Vite; Next.js: `productionBrowserSourceMaps` makes them public, so use the SDK's
   build plugin, which uploads and deletes them).
2. Upload them for the release with a build secret, never a `VITE_` or `NEXT_PUBLIC_` value.
3. Delete the `.map` files before the deploy, and let CI fail when one is left in the folder that is served.

## Tests the project keeps

- [ ] The cleaner removes addresses, tokens, queries and long numbers at any depth, and keeps the release.
- [ ] An error before the SDK is there arrives. Without an address nothing is loaded or sent.
- [ ] 401, a refused field and an aborted request are not reported; a changed contract is.
- [ ] A part that fails leaves the rest of the page, with "Try again".
- [ ] In a real browser, on the built app: an exception and a rejected promise with made-up personal data. The reports arrive, and a
      text search finds none of it.
