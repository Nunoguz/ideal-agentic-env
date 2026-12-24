# Consent without a paid service

The code is `fixtures/node-next/apps/web` in the marketplace repository. It ran in Chromium, Firefox and WebKit with an invented tracker: no
request before the answer, one after agreeing, none after withdrawing. There is no library and no outside service in it.

## Pitfalls

- **The tag manager is loaded first and "asks" later.** Its own request already sends the address and the browser to a third party. Load
  nothing of a purpose before the yes.
- **Embedded things count too:** videos, maps, fonts from another host, share buttons, chat windows. Show a picture with a button "Load the
  video from …" instead.
- **"Accept" as a coloured button and "Reject" as grey text,** or a refusal two clicks away. Give both the same button.
- **Withdrawing that only stores "no".** The script goes on until the page is left. Remove its cookies and load the page again.
- **Asking on every visit until somebody agrees.** A no is kept as long as a yes.
- **A new purpose under the old consent.** Raise `version`; everybody is asked again.
- **Safari keeps cookies that a script sets for about a week only,** so it asks more often there. When that matters, let the server set the
  `consent` cookie in its answer to `record`.
- **Consent for e-mail or calls** is not a cookie matter. Ask next to the field, unticked, and keep the proof with the account. Turkish law has
  its own registry for commercial messages (İYS): legal says whether it applies.

## The code

```ts file=node-next/apps/web/src/consent.ts
// Consent for what the page does not need to work: statistics, marketing. No service and no library. Nothing of a purpose
// is loaded before the person agreed to that purpose, and a "no" counts as much as a "yes".
export type Purpose = "statistics" | "marketing";
export interface Choice { version: string; at: string; granted: Purpose[] }

export interface ConsentRules {
  /** Change it when a purpose, a recipient or the text changes: then everybody is asked again. */
  version: string;
  purposes: readonly Purpose[];
  askAgainAfterDays: number;
  /** Cookies and storage keys each purpose leaves behind, by the start of their name. */
  traces: Partial<Record<Purpose, readonly string[]>>;
}
/** What consent needs from the browser; `browserPage` below is the real one. */
export interface Page { cookie: string; storage: Storage[]; hostname: string; reload(): void; now(): Date }
export const browserPage = (): Page => ({
  get cookie() { return document.cookie; },
  set cookie(value) { document.cookie = value; },
  storage: [localStorage, sessionStorage],
  hostname: location.hostname,
  reload: () => location.reload(),
  now: () => new Date(),
});
const NAME = "consent";
const DAY = 86_400_000;

/** `record` sends the choice to the API as proof. The choice holds even when that fails. */
export function createConsent(rules: ConsentRules, page: Page = browserPage(), record: (choice: Choice) => Promise<unknown> = async () => {}) {
  const waiting = new Map<Purpose, (() => void)[]>();
  const started = new Set<Purpose>();
  const listeners = new Set<() => void>();
  let choice = read();

  function read(): Choice | null {
    const raw = page.cookie.split("; ").find((c) => c.startsWith(`${NAME}=`))?.slice(NAME.length + 1);
    try {
      const saved = JSON.parse(decodeURIComponent(raw ?? "null")) as Choice | null;
      if (saved?.version !== rules.version || !Array.isArray(saved.granted)) return null;
      const age = page.now().getTime() - Date.parse(saved.at);
      return age >= 0 && age < rules.askAgainAfterDays * DAY ? { ...saved, granted: rules.purposes.filter((p) => saved.granted.includes(p)) } : null;
    } catch {
      return null; // a damaged cookie is no consent
    }
  }
  function removeTraces(purpose: Purpose) {
    const own = (name: string) => rules.traces[purpose]?.some((start) => name.startsWith(start));
    const parts = page.hostname.split(".");
    const domains = ["", ...parts.slice(0, -1).map((_, i) => `; domain=${parts.slice(i).join(".")}`)];
    for (const name of page.cookie.split("; ").map((c) => c.split("=")[0]!).filter(own)) for (const domain of domains) page.cookie = `${name}=; path=/; max-age=0${domain}`;
    for (const store of page.storage) for (const key of Object.keys(store).filter(own)) store.removeItem(key);
  }
  function start(purpose: Purpose) {
    started.add(purpose);
    for (const run of waiting.get(purpose)?.splice(0) ?? []) run();
  }

  return {
    /** null: not answered yet, or to be asked again. */
    choice: () => choice,
    allows: (purpose: Purpose) => choice?.granted.includes(purpose) ?? false,
    /** Runs once: now, or when the person agrees. The only place that loads a script of this purpose. */
    whenAllowed(purpose: Purpose, run: () => void) {
      waiting.set(purpose, [...(waiting.get(purpose) ?? []), run]);
      if (choice?.granted.includes(purpose)) start(purpose);
    },
    decide(granted: readonly Purpose[]) {
      choice = { version: rules.version, at: page.now().toISOString(), granted: rules.purposes.filter((p) => granted.includes(p)) };
      page.cookie = `${NAME}=${encodeURIComponent(JSON.stringify(choice))}; path=/; max-age=${rules.askAgainAfterDays * 86_400}; samesite=lax; secure`;
      void record(choice).catch(() => {});
      const refused = rules.purposes.filter((p) => !choice!.granted.includes(p));
      refused.forEach(removeTraces);
      for (const listener of listeners) listener();
      // A script that runs cannot be taken back. Only a new page is free of it.
      if (refused.some((p) => started.has(p))) return page.reload();
      choice.granted.forEach(start);
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
export type Consent = ReturnType<typeof createConsent>;
```

```tsx file=node-next/apps/web/src/consent-notice.tsx
import { type FormEvent, useState, useSyncExternalStore } from "react";
import type { Consent, Purpose } from "./consent.ts";

const TEXTS: Record<Purpose, { name: string; about: string }> = {
  statistics: { name: "Statistics", about: "Which pages are used, to improve them. Kept for 90 days on our own server." },
  marketing: { name: "Marketing", about: "Whether an advertisement led you here. Shared with the named advertising partner." },
};

/** Asks until there is an answer. The page can be used meanwhile, and closing or scrolling is not an answer. */
export function ConsentNotice({ consent, purposes }: { consent: Consent; purposes: readonly Purpose[] }) {
  const choice = useSyncExternalStore(consent.subscribe, consent.choice);
  const [open, setOpen] = useState(false);
  if (choice && !open) return <button onClick={() => setOpen(true)}>Cookie settings</button>;
  const decide = (granted: readonly Purpose[]) => {
    setOpen(false);
    consent.decide(granted);
  };
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    decide(new FormData(event.currentTarget).getAll("purpose") as Purpose[]);
  };
  return (
    <section aria-label="Cookies">
      {/* The notice informs; it is not something to agree to. */}
      <h2>Privacy notice</h2>
      <p>This site keeps what it needs to work. <a href="/privacy">How we use personal data</a></p>
      <h2>Your choice</h2>
      <p>You decide about everything else, and can change it at any time under "Cookie settings".</p>
      <form onSubmit={save}>
        {purposes.map((p) => (
          <p key={p}>
            <label><input type="checkbox" name="purpose" value={p} defaultChecked={choice?.granted.includes(p) ?? false} /> {TEXTS[p].name}</label> {TEXTS[p].about}
          </p>
        ))}
        {/* Three buttons of one kind: a refusal takes one click, like an agreement. */}
        <button type="button" onClick={() => decide([])}>Reject all</button>
        <button type="button" onClick={() => decide(purposes)}>Accept all</button>
        <button>Save my choice</button>
      </form>
    </section>
  );
}
```

Use it at one place in the entry file, and only there load a script of a purpose:

```ts
const consent = createConsent(RULES, browserPage(), (choice) => api("/consents", { method: "POST", body: choice, schema: z.undefined() }));
consent.whenAllowed("statistics", () => import("./statistics.ts").then((s) => s.start()));
```

- `RULES.purposes`, the texts and the inventory name the same purposes and recipients.
- With server rendering, the server reads the `consent` cookie and leaves the question out when there is an answer, or it flashes on
  every page.
- A Content-Security-Policy that lists the allowed hosts catches what somebody adds past this code.
- The names in `traces` come from a look into the browser with the script running, not from its documentation alone.

## Proof on the server

The one responsible must be able to show the consent. Append, never update:

```sql
create table consent_events (
  id bigint generated always as identity primary key,
  subject text not null,          -- the account id, or a random id kept in the consent cookie; no address, no IP
  text_version text not null,     -- finds the exact text that was shown
  purpose text not null,
  granted boolean not null,
  source text not null,           -- "cookie notice", "sign-up form"
  at timestamptz not null default now()
);
```

Whether somebody may be contacted is the newest row for that subject and purpose. The table is personal data: it has a row in the
inventory and a period in the retention policy, and erasure keeps only what is needed as proof.

## Tests the project keeps

- [ ] Before the answer nothing of a purpose is loaded; "Reject all" takes one click and lasts.
- [ ] Withdrawing removes cookies and storage of that purpose and loads the page without it. The session stays.
- [ ] A new version, an old answer and a damaged cookie ask again.
- [ ] In a real browser with an empty profile: the list of hosts the page talks to before the answer is the own one.
