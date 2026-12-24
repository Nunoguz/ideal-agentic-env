# Forms and other changes

The component below is tested with Testing Library: field errors, focus, kept input, two clicks, sending again.

## Decide

| Question | Default |
| --- | --- |
| Which library? | The project's. Otherwise none: `FormData`, one schema and `useActionState`. A form library when fields depend on each other or rows are added and removed |
| When is a field checked? | On sending; a field that has an error is checked again while typing. Not at the first letter |
| Who decides? | The server. The browser's schema is a service to the person; the API checks everything again |
| How does the API name errors? | Stable codes per field (`{ "errors": { "item": "sold-out" } }`), never finished sentences: the browser knows the language |

## Pitfalls that give no error

- **React empties a `<form action>` after every action, also after a failed one.** Return the values and use them as
  `defaultValue`. A `<select>` needs a new `key` too, or it falls back to its first option.
- **React queues actions.** A second submit during the first runs after it and creates a second record. Refuse it in `onSubmit`.
- **`disabled` on the button while saving** takes the keyboard focus away. Use `aria-disabled` and refuse the submit.
- **A timeout is not a failure.** The server may have done the work. Send the same `Idempotency-Key` again for the same content,
  and a new one when the content changed (the API refuses an old key with other content).
- **An error for a field the form does not have** disappears. Show the general message then.
- **`Number("")` is 0** and `z.coerce.boolean()` turns `"false"` into `true`. Check for the empty text first; compare check boxes
  with `"on"`.
- **A 401 on saving:** stay on the page. Going to the sign-in page throws away what was typed.

## The form

```tsx file=node-next/apps/web/src/order-form.tsx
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
```

- **Next.js:** `useActionState` takes a Server Action in the same way. The action parses the `FormData` with the schema, checks
  the session and the record, returns `{ values, errors, message }`, and calls `revalidatePath` or `revalidateTag`. Do not return
  passwords or file contents in `values`. `redirect()` throws: call it outside `try`.
- **Vue and Nuxt:** `@submit.prevent`, a `pending` ref that is checked first, `v-model` keeps the input by itself. The rest is the
  same: one schema, errors by field, the key per content, focus after `nextTick`.

## Accessibility

- Every field has a `<label>`. The error is text under the field, tied with `aria-describedby`, and the field has
  `aria-invalid`. Color alone says nothing.
- After a failed submit the focus goes to the first wrong field. In a long form, add a summary with links on top.
- `role="status"` exists in the page before the message is written into it; screen readers miss one that appears with its text.
- `autocomplete`, `inputmode` and the right `type`. Never block pasting.

## Larger forms

- **Several steps:** each step has an address, and Back keeps the input. Save a draft on the server when it takes longer than a few
  minutes. No personal data in `localStorage`.
- **Leaving with unsaved input:** warn (`beforeunload` and the router's guard) only when something was changed.
- **Two people edit one record:** send the version that was loaded; the API answers 409, and the page shows both states.
- **Deleting:** offer to undo it, or ask with the name of the thing in the question. The button says "Delete invoice", not "Yes".
- **Files:** the backend stack's `service-feature` has the server side. Show progress and allow cancelling.
