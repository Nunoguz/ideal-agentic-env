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
