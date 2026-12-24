// The signed-in state of the app. The refresh token lives in the Keychain or Keystore, the access token only in memory.
// No Expo import here: session.test.ts runs it in Node.

export type Tokens = { accessToken: string; refreshToken: string; expiresIn: number };
export type AuthApi = {
  signIn(email: string, password: string): Promise<Tokens>;
  refresh(refreshToken: string): Promise<Tokens>;
  signOut(refreshToken: string): Promise<void>;
};
export type Vault = { get(): Promise<string | null>; set(value: string): Promise<void>; clear(): Promise<void> };
export type Status = "loading" | "signedOut" | "signedIn";

/** The server refused the credentials or the refresh token for good. Everything else (no network, a 500) is not this. */
export class Refused extends Error {}
/** There is no session any more: show the sign-in screen. */
export class SessionEnded extends Error {}

const EARLY_MS = 30_000; // a token that ends within half a minute is not used for a new request

export class Session {
  status: Status = "loading";
  private access: { token: string; until: number } | null = null;
  private refreshToken: string | null = null;
  private refreshing: Promise<string> | null = null;
  private epoch = 0; // raised when a session ends, so that a late refresh cannot bring it back
  private listeners = new Set<() => void>();
  private onEnd = new Set<() => Promise<void>>();

  constructor(
    private api: AuthApi,
    private vault: Vault,
    private now: () => number = Date.now,
  ) {}

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  getStatus = () => this.status;

  /** Work that belongs to the person who leaves: wipe the local data. Runs however the session ends. */
  whenEnded(fn: () => Promise<void>) {
    this.onEnd.add(fn);
  }

  /** At start, without a request: the app opens offline too. */
  async restore() {
    this.refreshToken = await this.vault.get().catch(() => null);
    this.set(this.refreshToken ? "signedIn" : "signedOut");
  }

  async signIn(email: string, password: string) {
    await this.keep(await this.api.signIn(email.trim(), password));
    this.set("signedIn");
  }

  /** A usable access token. Callers that arrive together share one refresh: a rotated token works only once. */
  async accessToken(): Promise<string> {
    if (this.access && this.access.until - EARLY_MS > this.now()) return this.access.token;
    this.refreshing ??= this.refresh().finally(() => (this.refreshing = null));
    return this.refreshing;
  }

  /** The server answered 401 to `token`: forget it, unless a newer one is already here. */
  expire(token: string) {
    if (this.access?.token === token) this.access = null;
  }

  private async refresh(): Promise<string> {
    const [old, epoch] = [this.refreshToken, this.epoch];
    if (!old) throw new SessionEnded("not signed in");
    let tokens: Tokens;
    try {
      tokens = await this.api.refresh(old);
    } catch (err) {
      // Only a clear refusal ends the session. Without a network the person stays signed in and works offline.
      if (!(err instanceof Refused)) throw err;
      if (epoch === this.epoch) await this.end();
      throw new SessionEnded("the server ended the session");
    }
    if (epoch !== this.epoch) throw new SessionEnded("signed out meanwhile");
    await this.keep(tokens);
    return tokens.accessToken;
  }

  /** `first` runs while the session still works (take the push token off the server); it may fail. */
  async signOut(first: () => Promise<void> = async () => {}) {
    await first().catch(() => {});
    const token = this.refreshToken;
    await this.end();
    if (token) await this.api.signOut(token).catch(() => {}); // offline: the server ends it when the token expires
  }

  private async keep(tokens: Tokens) {
    // Stored before it is used: after a crash the old token would already be spent.
    await this.vault.set(tokens.refreshToken);
    this.refreshToken = tokens.refreshToken;
    this.access = { token: tokens.accessToken, until: this.now() + tokens.expiresIn * 1000 };
  }

  private async end() {
    this.epoch++;
    this.access = null;
    this.refreshToken = null;
    await this.vault.clear().catch(() => {});
    for (const fn of this.onEnd) await fn().catch(() => {});
    this.set("signedOut");
  }

  private set(status: Status) {
    this.status = status;
    for (const fn of this.listeners) fn();
  }
}
