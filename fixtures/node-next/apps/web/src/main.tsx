import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { z } from "zod";
import { api } from "./api.ts";
import { ErrorBoundary } from "./error-boundary.tsx";
import { startErrorReports } from "./error-reports.ts";
import { OrderForm } from "./order-form.tsx";
import { OrdersScreen } from "./orders-screen.tsx";
import { createQueryClient } from "./queries.ts";
import { startServiceWorker } from "./service-worker.ts";
import { createSession } from "./session.ts";
import { UpdateNotice } from "./update-notice.tsx";

void startErrorReports({ dsn: import.meta.env.VITE_ERROR_DSN, release: import.meta.env.VITE_RELEASE ?? "dev" });

const session = createSession();
const client = createQueryClient(session.expired);
const filter = z.object({ status: z.enum(["open", "sent"]).catch("open"), page: z.coerce.number().int().min(1).catch(1) }).parse(Object.fromEntries(new URLSearchParams(location.search)));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <h1>Orders</h1>
      <UpdateNotice start={import.meta.env.PROD ? startServiceWorker : undefined} />
      <ErrorBoundary>
        <OrderForm />
        <OrdersScreen filter={filter} />
      </ErrorBoundary>
    </QueryClientProvider>
  </StrictMode>,
);
client
  .fetchQuery({ queryKey: ["me"], queryFn: ({ signal }) => api("/me", { schema: z.object({ id: z.string() }), signal }) })
  .then((me) => session.started(me.id))
  .catch(() => {}); // 401 has already led to the sign-in page; the screen shows every other failure
