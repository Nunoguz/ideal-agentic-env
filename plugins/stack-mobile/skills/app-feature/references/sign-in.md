# Sign-in and sessions in the app

The code is the demo app's (`fixtures/expo-app` in the marketplace repository): tested with Jest, and run as a release build
on an iOS simulator and an Android emulator. The server's half is in the backend plugin's `service-feature` (`auth.md`, §7).

## Decide first

| Question | Default | Choose something else when |
| --- | --- | --- |
| Who checks the password? | The provider the organization already runs, in the system browser (`expo-auth-session`, authorization code with PKCE) | Customers have accounts of this product only: its own API, as below |
| What does the phone keep? | Only the refresh token, in the Keychain or Keystore; the access token stays in memory | Never a password, and never `AsyncStorage` |
| How long is a person signed in? | Until sign-out or the server's limit; the app opens without a network | Sensitive data: ask for the face or fingerprint at the start (`requireAuthentication` of `expo-secure-store`) |
| Other people's sign-in (Google, a social network)? | None | If there is one, the App Store wants an equal option that respects privacy (guideline 4.8), such as Sign in with Apple |

Never show a provider's sign-in page in a `WebView`: the app could read the password, and Google refuses it.

## What the server must do

Short access tokens (minutes), a refresh token that changes at every use, and the end of the whole session when an old one
comes back. A clear 400 or 401 for a refused token, and any other status when the server itself has a problem: the app ends
the session on the first and keeps it on the second.

## The session

```ts file=expo-app/src/session/session.ts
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
```

```ts file=expo-app/src/session/vault.ts
// The refresh token in the iOS Keychain or the Android Keystore.
import * as SecureStore from "expo-secure-store";
import Storage from "expo-sqlite/kv-store";
import type { Vault } from "./session";

const KEY = "session.refresh";
const MARK = "session.installed";
// Not in a backup and not on another device. A background task that needs the token uses AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY.
const options: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export const vault: Vault = {
  async get() {
    // iOS keeps Keychain items when the app is deleted. A new install must not open the last person's session.
    if ((await Storage.getItem(MARK)) === null) {
      await SecureStore.deleteItemAsync(KEY, options);
      await Storage.setItem(MARK, "1");
      return null;
    }
    try {
      return await SecureStore.getItemAsync(KEY, options);
    } catch {
      // Android: the key is gone (a restored backup, a changed screen lock). The value can never be read again.
      await SecureStore.deleteItemAsync(KEY, options);
      return null;
    }
  },
  set: (value) => SecureStore.setItemAsync(KEY, value, options),
  clear: () => SecureStore.deleteItemAsync(KEY, options),
};
```

```ts file=expo-app/src/api/client.ts
// Every request of the app: a timeout, the access token, one retry after a 401, and errors the screens can tell apart.
import { Refused, type AuthApi, type Session, type Tokens } from "../session/session";

/** No answer: no network, a timeout, a server that is away. Try again later. */
export class Unreachable extends Error {}
/** The server answered with an error status. */
export class HttpError extends Error {
  constructor(readonly status: number) {
    super(`the server answered ${status}`);
  }
}

type Options = { method?: string; body?: unknown; headers?: Record<string, string>; timeoutMs?: number };

export async function send(url: string, { method = "GET", body, headers = {}, timeoutMs = 10_000 }: Options = {}): Promise<Response> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method,
      signal: abort.signal,
      headers: { accept: "application/json", ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Unreachable("the server could not be reached");
  } finally {
    clearTimeout(timer);
  }
}

export function authApi(baseUrl: string): AuthApi {
  const post = async (path: string, body: unknown) => {
    const res = await send(`${baseUrl}${path}`, { method: "POST", body });
    if (res.status === 400 || res.status === 401) throw new Refused("refused");
    if (!res.ok) throw new HttpError(res.status);
    return res;
  };
  return {
    signIn: async (email, password) => (await post("/auth/sign-in", { email, password })).json() as Promise<Tokens>,
    refresh: async (refreshToken) => (await post("/auth/refresh", { refreshToken })).json() as Promise<Tokens>,
    signOut: async (refreshToken) => void (await post("/auth/sign-out", { refreshToken })),
  };
}

export function apiClient(baseUrl: string, session: Session) {
  return async function api<T>(path: string, options: Options = {}): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const token = await session.accessToken();
      const res = await send(`${baseUrl}${path}`, { ...options, headers: { ...options.headers, authorization: `Bearer ${token}` } });
      if (res.status === 401 && attempt === 0) {
        session.expire(token);
        continue;
      }
      if (!res.ok) throw new HttpError(res.status);
      return (res.status === 204 ? undefined : await res.json()) as T;
    }
  };
}
```

What is easy to get wrong here:
- **Two refreshes at once.** Every screen asks for data at the start. Without the shared promise, the second refresh uses a
  spent token, and the server ends the session of an honest person.
- **No network is not a refusal.** An app that signs out on every failed refresh loses people in the subway, and their data.
- **A late answer.** A refresh that returns after sign-out would sign the person in again; `epoch` stops it.
- **The Keychain outlives the app on iOS.** A new install finds the old token. The mark in ordinary storage disappears with the
  app, so its absence means a new install.
- **Android backups** bring the encrypted value to a phone that has no key. Reading then throws: treat it as signed out.

## The screens

- Guard the screens with `Stack.Protected` and leave only the sign-in open. With a second open screen, a signed-out start may
  open that one.
- Keep the splash screen until the vault was read, or the sign-in screen flashes for a signed-in person.
- `textContentType` and `autoComplete` (`username` or `email`, `current-password`, `new-password`, `one-time-code`) let the
  password manager help. Allow pasting. The keyboard's "next" goes to the password, "go" signs in.
- The same message for an unknown address and a wrong password, and another one for no connection.
- Sign-out asks first when changes were not sent yet, because it deletes them.
- An app that creates accounts deletes them in the app too (App Store and Play).

## Tests the project keeps

- [ ] The app starts from the vault without a request, signed in and signed out.
- [ ] Requests that arrive together cause one refresh.
- [ ] No network: still signed in. A refusal: signed out, vault empty, local data gone.
- [ ] A refresh that ends after sign-out changes nothing. A 401 for an old token does not throw away a newer one.
- [ ] A value that cannot be decrypted, and one from a deleted installation, are no session.
- [ ] On a device: a wrong password, sign-in, restart, sign-out, restart. The server ends the session while the app is closed.
