import { z } from "zod";

const problem = z.object({ title: z.string(), code: z.string().optional(), errors: z.record(z.string(), z.string()).optional() });

/** `status` 0: no answer (offline, timeout). `code` and the values of `fields` are stable codes; the screen has the texts. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string>;
  constructor(status: number, code: string, fields: Record<string, string> = {}) {
    super(`${status} ${code}`);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

/** Trying again can help: no answer, too many requests, or a failure of the server. */
export const isTemporary = (error: unknown) => error instanceof ApiError && (error.status === 0 || error.status === 429 || error.status >= 500);

export interface ApiRequest<T> { schema: z.ZodType<T>; method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; body?: unknown; signal?: AbortSignal; idempotencyKey?: string; timeoutMs?: number }

/** The only place that calls `fetch`. `path` starts with "/": the API has the site's origin, so the session cookie goes along. */
export async function api<T>(path: string, { schema, method = "GET", body, signal, idempotencyKey, timeoutMs = 15_000 }: ApiRequest<T>): Promise<T> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const headers: Record<string, string> = { accept: "application/json" };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (idempotencyKey) headers["idempotency-key"] = idempotencyKey;
  let status = 0;
  let text: string;
  try {
    const response = await fetch(path, {
      method, headers, credentials: "same-origin", signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    status = response.status;
    text = await response.text();
  } catch (error) {
    if (signal?.aborted) throw error; // the screen went away; nobody waits for this
    throw new ApiError(0, timeout.aborted ? "timeout" : "offline");
  }
  let json: unknown;
  try {
    json = text === "" ? undefined : JSON.parse(text);
  } catch {
    json = undefined; // a proxy answered with a page of HTML
  }
  if (status < 200 || status > 299) {
    const { data } = problem.safeParse(json);
    throw new ApiError(status, data?.code ?? "unexpected", data?.errors);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new ApiError(status, "contract"); // the API changed; do not show half of it
  return parsed.data;
}
