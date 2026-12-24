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
