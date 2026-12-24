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
