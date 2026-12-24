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
