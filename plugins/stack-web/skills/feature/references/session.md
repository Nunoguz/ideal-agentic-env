# The session in the browser

How sessions are made and checked is the backend's job (`service-feature` in the backend stacks). This file is about the page.

## Decide

| Question | Default |
| --- | --- |
| Where is the session? | In an `HttpOnly` cookie. The page cannot read it, and no token is in `localStorage`, a store or the address |
| How does the page know who is signed in? | It asks `GET /me`. The answer has a name and what the person may do, for showing and hiding only |
| Same origin or another one for the API? | The same: the web server passes `/api` on. No CORS, no third-party cookie, and `SameSite` works |
| What happens after sign-out? | A full page load. Memory, cached answers and open connections are gone with the old page |

## Pitfalls that give no error

- **Sign-out with a router push** keeps the query cache. The next person on this computer sees the last one's data.
- **Other tabs** stay signed in on the screen, and after a change of user they write as the new one. Tell them.
- **The Back button after sign-out** can show the old page from memory (`pageshow` with `persisted`). Load it again.
- **A sign-out that failed** (offline) but looks as if it worked: the session is still open on the server. Say so.
- **401 and 403 treated the same:** a signed-in person without the right lands on the sign-in page again and again.
- **Every 401 leads to the sign-in page:** a refresh in the background then throws away a half-filled form. Leave only when the
  screen has nothing to lose.
- **A check in the router, in middleware or in a layout is not access control.** It can be passed by, and a layout does not run
  again on every navigation. The data function or the API decides.
- **A page with personal data in a shared cache** (a CDN, `s-maxage`, a static route). Send `Cache-Control: private, no-store`.

## The code

```ts file=node-next/apps/web/src/session.ts
type Message = { type: "signed-out" } | { type: "signed-in"; userId: string };

/** What the session needs from the page; `browserPage` below is the real one. */
export interface Page {
  path(): string;
  /** Loads a page from the server. A router push would keep the memory: cached answers, open connections. */
  load(path: string): void;
  reload(): void;
  /** The browser shows a page from its back/forward cache, with everything that was on it. */
  onRestore(listener: () => void): void;
}
export interface Channel { postMessage(message: Message): void; onmessage: ((event: MessageEvent<Message>) => void) | null }

export const browserPage: Page = {
  path: () => location.pathname + location.search,
  load: (path) => location.replace(path),
  reload: () => location.reload(),
  onRestore: (listener) => window.addEventListener("pageshow", (event) => event.persisted && listener()),
};

/** One per tab. The cookie is HttpOnly, so the page learns about the session from the API and from the other tabs. */
export function createSession(page: Page = browserPage, channel: Channel = new BroadcastChannel("session")) {
  let user: string | null = null;
  channel.onmessage = ({ data }) => {
    if (data.type === "signed-out") page.load("/sign-in");
    // Somebody else signed in: this tab still shows the first person's data, and would now write as the second.
    else if (user !== null && user !== data.userId) page.reload();
  };
  page.onRestore(() => page.reload());
  return {
    /** With the id from `/me` when the app starts. */
    started(userId: string) {
      user = userId;
      channel.postMessage({ type: "signed-in", userId });
    },
    /** The first query of a screen was answered with 401. */
    expired() {
      page.load(`/sign-in?return=${encodeURIComponent(page.path())}`);
    },
    /** Throws when the server did not end the session: the person is still signed in, and must know it. */
    async signOut(request: () => Promise<unknown>) {
      await request();
      channel.postMessage({ type: "signed-out" });
      page.load("/sign-in");
    },
  };
}
```

- `started` runs with the answer of `/me` when the app starts. `expired` is what `createQueryClient` in `data.md` calls.
- Also end what the page has open or saved: the push subscription, service worker caches with answers of the API, persisted
  queries. Send `Clear-Site-Data: "cache", "storage"` with the sign-out answer when nothing else on the site needs them.
- **Where to go after sign-in** comes from the address, so it can be forged: accept only a path of this site. The server checks it
  (`safeReturnPath` in stack-node, the framework's own check in the others).
- **Cross-site requests:** the browser sends `Sec-Fetch-Site` and `Origin` by itself. When the backend uses an anti-forgery token,
  add it in the one place that calls `fetch`.
- **Next.js:** read the session in one `server-only` function wrapped in React's `cache`, call it in every page, action and route
  handler, and pass only the needed fields on to Client Components.
- **Nuxt:** forward the cookie on the server with `useRequestFetch`. Never keep the user in a module-level variable.

## Tests the project keeps

- [ ] Sign-out loads the sign-in page, in a second tab too, and Back does not show the old page.
- [ ] A failed sign-out leaves the person signed in, with a message.
- [ ] 401 on the first load leads to sign-in and back to the same page. 401 on saving keeps the input.
- [ ] 403 shows its own message.
- [ ] End to end: nothing in `localStorage`, `sessionStorage` or `document.cookie` opens a session.
