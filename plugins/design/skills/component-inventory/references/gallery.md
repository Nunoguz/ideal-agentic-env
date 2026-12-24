# The gallery page

One page of the app itself, so components get the app's real styles, fonts and providers. No extra tool, no second build to maintain.

## Where it lives

| Framework | Page | How it stays out of production |
| --- | --- | --- |
| Vite (React, Vue) | `gallery.html` next to `index.html`, with its own entry file | `vite build` starts at `index.html` only. Open `/gallery.html` in `vite` |
| Next.js | `app/gallery/page.tsx` | First line of the page: `if (process.env.NODE_ENV === "production" && !process.env.GALLERY) notFound();` |
| Nuxt | `app/pages/gallery.vue` | Remove the route in the `pages:extend` hook unless `import.meta.dev` or `GALLERY` is set |
| Expo | `src/app/gallery.tsx` | `if (!__DEV__) return <Redirect href="/" />;` |

After the first build, search the output for the page's title. Only the Vite page was run in this plugin's fixture; the other rows are
guidance.

## What is on it

- One section per component, with its name as heading, and inside it each variant and each state: default, disabled, pending, error,
  and for data the four states (loading, empty, error, filled).
- One specimen with a text three times as long as usual, and one with the longest language of the project.
- Invented data only. Answers of the API are replaced on the page itself, so it runs without a backend.
- No second look: no frames, badges or explanations with styles of their own beyond the project's tokens.

## Example (React with Vite)

```tsx file=node-next/apps/web/src/gallery.tsx
// Every shared component in every variant and state, on one page. For development only: `vite build` starts at index.html
// and never sees this file. Open it with `vite` at /gallery.html.
import { QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { OrderForm } from "./order-form.tsx";
import { OrdersScreen } from "./orders-screen.tsx";
import { createQueryClient } from "./queries.ts";

// Invented answers, chosen by the page number. No backend, no real data.
const LONG = "Tea for the whole department, without sugar, with the good cups from the second shelf ".repeat(3);
const answers: Record<string, () => Promise<Response>> = {
  1: async () => Response.json({ items: [{ id: "1", item: "Tea", status: "open" }, { id: "2", item: LONG, status: "open" }], total: 2 }),
  2: async () => Response.json({ items: [], total: 0 }),
  3: async () => Response.json({ title: "Forbidden", code: "forbidden" }, { status: 403 }),
  4: () => new Promise(() => {}),
};
window.fetch = async (input) => answers[new URL(String(input), location.origin).searchParams.get("page") ?? "1"]!();

function Specimen({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section aria-label={name}>
      <h2>{name}</h2>
      {children}
    </section>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={createQueryClient(() => {})}>
      <h1>Component gallery</h1>
      <Specimen name="OrderForm">
        <OrderForm />
      </Specimen>
      <Specimen name="OrdersScreen, filled and with a long text">
        <OrdersScreen filter={{ status: "open", page: 1 }} />
      </Specimen>
      <Specimen name="OrdersScreen, empty">
        <OrdersScreen filter={{ status: "open", page: 2 }} />
      </Specimen>
      <Specimen name="OrdersScreen, failed">
        <OrdersScreen filter={{ status: "open", page: 3 }} />
      </Specimen>
      <Specimen name="OrdersScreen, loading">
        <OrdersScreen filter={{ status: "open", page: 4 }} />
      </Specimen>
    </QueryClientProvider>
  </StrictMode>,
);
```

`gallery.html` is a copy of `index.html` with this entry file and `<meta name="robots" content="noindex" />`.

## Verify it

Start the development server and run `ui-verify` with the page's address in `UI_VERIFY_ROUTES`. It cannot be the production preview,
which does not have the page. Look at the pictures: states that are missing or look alike are easier to see here than on any screen.
