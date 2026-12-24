# Data in the browser: loading, cache, lists

The files below are a React app that this plugin's repository compiles in strict mode and tests with Testing Library.

## Decide

| Question | Default |
| --- | --- |
| Where is it loaded? | On the server when the framework can (Next.js, Nuxt). In the browser: what changes while the page is open, and apps without a server |
| Which library? | The one that is there. Otherwise TanStack Query (React, Vue). Not `useEffect` with `fetch`: it has no cancelling, no cache and no order |
| How long is an answer fresh? | 30 seconds. Longer for lists that rarely change. 0 where an old value does harm (stock, a balance) |
| Where does the state live? | Server data in the query cache, filters in the address, the rest in components. Never copy server data into a store |

## Pitfalls that give no error

- **The key lacks something the request depends on** (filter, page, language, tenant): the screen shows another filter's data.
- **An older answer arrives last.** The library ignores it only when the key is complete; pass `signal` on to cancel it too.
- **One `QueryClient` for the whole server process** (Next.js, SSR): one user's data goes to the next. Create it per request.
- **Retries of a refusal.** 403 or 422 tried three times only delays the message. Retry no answer, 429 and 5xx.
- **`error` checked before `data`:** one failed refresh in the background removes a list that was fine.
- **A change without invalidation:** the list shows the old state until somebody reloads.
- **Nuxt:** `useFetch` belongs in `setup`, and a `key` of your own contains every parameter; in a click handler use `$fetch`.
- **A type assertion on the answer** (`as Order[]`) moves the crash to a random component. Parse it at the boundary.

## The only place that calls `fetch`

```ts file=node-next/apps/web/src/api.ts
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
```

`errors` follows the API's own error shape. When the project's shape differs, change `problem` and nothing else.

## Queries

```ts file=node-next/apps/web/src/queries.ts
import { QueryCache, QueryClient, queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { api, ApiError, isTemporary } from "./api.ts";

const order = z.object({ id: z.string(), item: z.string(), status: z.enum(["open", "sent"]).catch("open") });
const orderPage = z.object({ items: z.array(order), total: z.number().int() });
export type OrderFilter = { status: "open" | "sent"; page: number };

/** In the browser once per tab. On a server (Next.js) once per request: a shared one gives one user's data to the next. */
export const createQueryClient = (onSignedOut: () => void) =>
  new QueryClient({
    queryCache: new QueryCache({
      onError(error, query) {
        // Only when the screen has nothing yet. A refresh in the background must not throw away a half-filled form.
        if (error instanceof ApiError && error.status === 401 && query.state.data === undefined) onSignedOut();
      },
    }),
    defaultOptions: {
      queries: { staleTime: 30_000, retry: (failures, error) => failures < 2 && isTemporary(error) },
      mutations: { retry: false }, // a repeat is safe only with an Idempotency-Key; the form decides
    },
  });

/** The key holds everything the request depends on. All order keys start with "orders", so one call refreshes them. */
export const ordersQuery = (filter: OrderFilter) =>
  queryOptions({
    queryKey: ["orders", filter],
    queryFn: ({ signal }) => api(`/orders?${new URLSearchParams({ status: filter.status, page: String(filter.page) })}`, { schema: orderPage, signal }),
  });
export const refreshOrders = (client: QueryClient) => client.invalidateQueries({ queryKey: ["orders"] });

export const newOrder = z.object({ item: z.string().trim().min(1, "required").max(100, "too-long"), size: z.enum(["small", "large"], "required") });
export type NewOrder = z.infer<typeof newOrder>;
export const createOrder = (body: NewOrder, idempotencyKey: string) => api("/orders", { method: "POST", body, idempotencyKey, schema: z.object({ id: z.string() }) });
```

## A screen with its four states

```tsx file=node-next/apps/web/src/orders-screen.tsx
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ApiError } from "./api.ts";
import { ordersQuery, type OrderFilter } from "./queries.ts";

/** `filter` comes from the address (`?status=open&page=2`), so reload, Back and a shared link show the same list. */
export function OrdersScreen({ filter }: { filter: OrderFilter }) {
  const { data, error, refetch, isFetching, isPlaceholderData } = useQuery({ ...ordersQuery(filter), placeholderData: keepPreviousData });

  // Data first: when a refresh fails, the list that is there stays, with a note.
  if (data) {
    return (
      <section aria-busy={isPlaceholderData}>
        {error && (
          <p role="status">
            This list may be old.{" "}
            {error instanceof ApiError && error.status === 401 ? <a href="/sign-in" target="_blank" rel="noopener">Sign in again</a> : <button onClick={() => void refetch()}>Refresh</button>}
          </p>
        )}
        {data.items.length === 0
          ? <p>No {filter.status} orders. New orders appear here.</p>
          : <ul>{data.items.map((o) => <li key={o.id}>{o.item}</li>)}</ul>}
      </section>
    );
  }
  if (error) return <p role="alert">The orders could not be loaded. <button aria-disabled={isFetching} onClick={() => void refetch()}>Try again</button></p>;
  return <p role="status">Loading orders…</p>;
}
```

## Lists, updates, live data

- **Pages:** keep the last page while the next one loads (`keepPreviousData`) and mark it as busy. For endless lists use the
  library's infinite query with the API's cursor; page numbers skip or repeat rows when new ones arrive.
- **More than a few hundred rows:** page or virtualize. Never load everything to filter it in the browser.
- **Typing in a search field:** wait about 300 ms, cancel the request before, keep the text in the address with `replace`.
- **Optimistic update:** only for small changes that almost never fail (a star, a check mark). Cancel running queries, keep the
  old value, write the new one, put the old one back on failure, invalidate at the end. Never for money or for a deletion.
- **Live data:** start with a refetch interval. Server-sent events when seconds matter; each event invalidates the key, so there
  is one way in which data gets into the cache.
- **Saved to disk** (a persisted cache, a service worker): it survives sign-out. Delete it there (`session.md`), or do not save
  personal data at all.
