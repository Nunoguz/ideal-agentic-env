import { useQueryClient } from "@tanstack/react-query";
import { useActionState, useEffect, useRef } from "react";
import { ApiError } from "./api.ts";
import { createOrder, newOrder, refreshOrders, type NewOrder } from "./queries.ts";

type State = { values: Partial<Record<keyof NewOrder, string>>; errors: Record<string, string>; message: string; attempt: number };
const FIELD_TEXT: Record<string, string> = { required: "Fill in this field.", "too-long": "Use at most 100 characters.", "sold-out": "This item is sold out. Choose another one." };
const fieldText = (code: string) => FIELD_TEXT[code] ?? "Check this field.";

function messageFor(error: unknown): string {
  if (!(error instanceof ApiError)) throw error; // a bug: the error boundary shows it
  if (error.status === 401) return "Your session has ended. Sign in in a new tab, then send this form again.";
  if (error.status === 403) return "You may not create orders.";
  if (error.status === 0) return "No answer from the server. Send again: the order is created only once.";
  return "The order was not saved. Try again.";
}

export function OrderForm() {
  const client = useQueryClient();
  const form = useRef<HTMLFormElement>(null);
  // The same content keeps its key, so sending again after a timeout cannot create a second order.
  const intent = useRef({ content: "", key: "" });

  const [state, submit, pending] = useActionState<State, FormData>(
    async (previous, data) => {
      const values = Object.fromEntries([...data].map(([k, v]) => [k, String(v)]));
      const attempt = previous.attempt + 1;
      const parsed = newOrder.safeParse(values);
      if (!parsed.success) return { values, attempt, message: "", errors: Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])) };
      const content = JSON.stringify(parsed.data);
      if (intent.current.content !== content) intent.current = { content, key: crypto.randomUUID() };
      try {
        await createOrder(parsed.data, intent.current.key);
      } catch (error) {
        const message = messageFor(error);
        const errors = Object.fromEntries(Object.entries((error as ApiError).fields).filter(([field]) => field in newOrder.shape));
        return { values, attempt, errors, message: Object.keys(errors).length ? "" : message };
      }
      intent.current = { content: "", key: "" };
      void refreshOrders(client);
      return { values: {}, attempt, errors: {}, message: "Order created." };
    },
    { values: {}, errors: {}, message: "", attempt: 0 },
  );

  useEffect(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), [state]);

  const invalid = (name: keyof NewOrder) => (state.errors[name] ? { "aria-invalid": true, "aria-describedby": `${name}-error` } : {});
  const error = (name: keyof NewOrder) => state.errors[name] && <p id={`${name}-error`}>{fieldText(state.errors[name])}</p>;
  return (
    // React waits for the first submit and then runs the second one, so a double click would send twice.
    <form ref={form} action={submit} onSubmit={(event) => pending && event.preventDefault()} noValidate>
      <label htmlFor="item">Item</label>
      {/* React empties the form after every action, also after a failed one: `defaultValue` brings the text back. */}
      <input id="item" name="item" defaultValue={state.values.item} {...invalid("item")} />
      {error("item")}
      <label htmlFor="size">Size</label>
      <select key={state.attempt} id="size" name="size" defaultValue={state.values.size ?? ""} {...invalid("size")}>
        <option value="">Choose a size</option>
        <option value="small">Small</option>
        <option value="large">Large</option>
      </select>
      {error("size")}
      <button aria-disabled={pending}>{pending ? "Saving…" : "Create order"}</button>
      <p role="status">{state.message}</p>
    </form>
  );
}
