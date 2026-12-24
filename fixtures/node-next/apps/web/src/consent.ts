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
