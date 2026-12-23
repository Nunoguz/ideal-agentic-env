import swagger from "@fastify/swagger";
import Fastify, { type RouteOptions } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { requireSessions } from "./auth-hook.ts";
import { answerOnce, receiveWebhook } from "./once-routes.ts";
import { verifyPassword } from "./passwords.ts";
import { pgTransaction } from "./pg-transaction.ts";
import { isCrossSiteChange } from "./request-guards.ts";
import { createSessions } from "./sessions.ts";
import { receiptStore, sessionStore } from "./stores.ts";
import { receiptRoutes } from "./upload-routes.ts";

export interface Config {
  publicOrigin: string;
  webhookSecrets: string[];
  uploadDir: string;
}

const DAY = 86_400_000;
const partnerEvent = z.object({ type: z.string().min(1) });
const signInSchema = {
  body: { type: "object", required: ["login", "password"], additionalProperties: false, properties: { login: { type: "string", maxLength: 100 }, password: { type: "string", maxLength: 200 } } },
  response: { 204: { type: "null", description: "Signed in" }, 401: { type: "null", description: "Wrong login or password" } },
} as const;
const orderSchema = {
  headers: { type: "object", properties: { "idempotency-key": { type: "string", maxLength: 255 } } },
  body: { type: "object", required: ["item"], additionalProperties: false, properties: { item: { type: "string", minLength: 1, maxLength: 100 } } },
} as const;

export async function buildApp(pool: Pool, config: Config, onRoute?: (route: RouteOptions) => void) {
  const app = Fastify({ logger: false, bodyLimit: 100_000, requestTimeout: 30_000 });
  if (onRoute) app.addHook("onRoute", onRoute);
  await app.register(swagger, { openapi: { openapi: "3.1.0", info: { title: "Fixture API", version: "1.0.0" } } });
  const transaction = pgTransaction(pool);
  const sessions = createSessions(sessionStore(pool), { idleMs: 14 * DAY, absoluteMs: 90 * DAY });
  const auth = await requireSessions(app, sessions, config.publicOrigin);

  app.get("/health/live", { config: { public: true } }, async () => ({ status: "ok" }));

  app.post<{ Body: { login: string; password: string } }>("/auth/sign-in", { config: { public: true }, schema: signInSchema }, async (request, reply) => {
    // Without a cookie the hook does not check this: somebody could sign the browser in to their own account.
    if (isCrossSiteChange(request.method, request.headers, config.publicOrigin)) return reply.code(403).send();
    const { rows } = await pool.query<{ id: string; password_hash: string }>("SELECT id, password_hash FROM users WHERE login = $1", [request.body.login]);
    const { ok } = await verifyPassword(request.body.password, rows[0]?.password_hash ?? null);
    if (!ok || !rows[0]) return reply.code(401).send();
    await auth.signIn(request, reply, rows[0].id);
    return reply.code(204).send();
  });
  app.post("/auth/sign-out", async (request, reply) => {
    await auth.signOut(request, reply);
    return reply.code(204).send();
  });
  app.get("/me", async (request) => ({ id: request.session!.userId }));

  app.post<{ Body: { item: string } }>("/orders", { schema: orderSchema }, (request, reply) =>
    answerOnce(request, reply, transaction, "create-order", async (query) => {
      const [order] = await query("INSERT INTO orders (user_id, item) VALUES ($1, $2) RETURNING id", [request.session!.userId, request.body.item]);
      return { status: 201, body: JSON.stringify({ id: String(order!.id) }) };
    }),
  );

  await receiveWebhook(app, {
    path: "/webhooks/partner", scope: "partner", secrets: config.webhookSecrets, transaction,
    async save(query, event) {
      await query("INSERT INTO partner_events (event_type) VALUES ($1)", [partnerEvent.parse(event).type]);
    },
  });
  await receiptRoutes(app, { folder: config.uploadDir, store: receiptStore(pool) });
  return app;
}
