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
