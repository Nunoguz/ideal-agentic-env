import { Refused, Session, SessionEnded, type AuthApi, type Vault } from "./session";

const memoryVault = (value: string | null = null): Vault & { value: string | null } => ({
  value,
  async get() { return this.value; },
  async set(v) { this.value = v; },
  async clear() { this.value = null; },
});
const tokens = (n: number) => ({ accessToken: `access-${n}`, refreshToken: `refresh-${n}`, expiresIn: 60 });
function world(over: Partial<AuthApi> = {}, saved: string | null = null) {
  let [n, time] = [0, 0];
  const api = { signIn: jest.fn(async () => tokens(++n)), refresh: jest.fn(async (_: string) => tokens(++n)), signOut: jest.fn(async () => {}), ...over };
  const vault = memoryVault(saved);
  return { api, vault, session: new Session(api, vault, () => time), pass: (ms: number) => (time += ms) };
}

test("the app starts from the vault without a request", async () => {
  const w = world({}, "refresh-0");
  expect(w.session.status).toBe("loading");
  await w.session.restore();
  expect(w.session.status).toBe("signedIn");
  expect(w.api.refresh).not.toHaveBeenCalled();
  const empty = world();
  await empty.session.restore();
  expect(empty.session.status).toBe("signedOut");
});

test("an access token is reused until shortly before it ends, and only the refresh token is stored", async () => {
  const w = world();
  await w.session.signIn(" ada@example.com ", "x");
  expect(w.api.signIn).toHaveBeenCalledWith("ada@example.com", "x");
  expect(w.vault.value).toBe("refresh-1");
  expect(await w.session.accessToken()).toBe("access-1");
  w.pass(31_000);
  expect(await w.session.accessToken()).toBe("access-2");
  expect(w.vault.value).toBe("refresh-2");
});

test("requests that arrive together share one refresh", async () => {
  const w = world({}, "refresh-0");
  await w.session.restore();
  const all = await Promise.all([1, 2, 3].map(() => w.session.accessToken()));
  expect(new Set(all).size).toBe(1);
  expect(w.api.refresh).toHaveBeenCalledTimes(1);
});

test("without a network the person stays signed in; a refusal ends the session and wipes the data", async () => {
  const w = world({ refresh: jest.fn().mockRejectedValueOnce(new Error("offline")).mockRejectedValueOnce(new Refused()) }, "refresh-0");
  const wipe = jest.fn(async () => {});
  w.session.whenEnded(wipe);
  await w.session.restore();
  await expect(w.session.accessToken()).rejects.toThrow("offline");
  expect(w.session.status).toBe("signedIn");
  await expect(w.session.accessToken()).rejects.toBeInstanceOf(SessionEnded);
  expect([w.session.status, w.vault.value, wipe.mock.calls.length]).toEqual(["signedOut", null, 1]);
});

test("a refresh that ends after sign-out does not bring the session back", async () => {
  let finish = (_: ReturnType<typeof tokens>) => {};
  const w = world({ refresh: () => new Promise((ok) => (finish = ok)) }, "refresh-0");
  await w.session.restore();
  const late = w.session.accessToken();
  await w.session.signOut();
  finish(tokens(9));
  await expect(late).rejects.toBeInstanceOf(SessionEnded);
  expect([w.session.status, w.vault.value]).toEqual(["signedOut", null]);
});

test("sign-out works offline, and the push token goes first, while the session still works", async () => {
  const w = world({ signOut: jest.fn(async () => { throw new Error("offline"); }) });
  await w.session.signIn("a", "b");
  const seen: string[] = [];
  await w.session.signOut(async () => { seen.push(await w.session.accessToken()); throw new Error("offline"); });
  expect(seen).toEqual(["access-1"]);
  expect(w.session.status).toBe("signedOut");
});

test("a 401 for an old token does not throw away a newer one", async () => {
  const w = world();
  await w.session.signIn("a", "b");
  w.session.expire("access-0");
  expect(await w.session.accessToken()).toBe("access-1");
  w.session.expire("access-1");
  expect(await w.session.accessToken()).toBe("access-2");
});
