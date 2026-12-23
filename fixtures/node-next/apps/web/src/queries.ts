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
