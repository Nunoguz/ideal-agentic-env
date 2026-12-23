// The budget and the approval against PostgreSQL, with parallel requests, and the routes over HTTP.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import Fastify from "fastify";
import type pg from "pg";
import { sqlBudget } from "../src/ai/budget.ts";
import type { ModelReply, Transport } from "../src/ai/gateway.ts";
import { readFeature } from "../src/ai/register.ts";
import { supportRoutes } from "../src/ai/support-route.ts";
import { createSupport } from "../src/ai/support.ts";
import { pgTransaction } from "../src/pg-transaction.ts";
import { testDatabase } from "./database.ts";

const feature = readFeature(new URL("../../../ai-features.json", import.meta.url), "support-assistant");
let pool: pg.Pool;
let ada: string;
let bob: string;
before(async () => {
  pool = await testDatabase("ai");
  [ada, bob] = await Promise.all(["ada", "bob"].map(async (login) => (await pool.query<{ id: string }>("INSERT INTO users (login, password_hash) VALUES ($1, 'x') RETURNING id", [login])).rows[0]!.id)) as [string, string];
});
after(() => pool?.end());

const spent = async (name: string, scope: string) => Number((await pool.query<{ micro_usd: string }>("SELECT micro_usd FROM ai_spend WHERE feature = $1 AND scope = $2", [name, scope])).rows[0]?.micro_usd ?? 0);

test("parallel requests at the end of the budget do not pass it together", async () => {
  const budget = sqlBudget(pgTransaction(pool));
  const f = { ...feature, name: "parallel", dailyUsdPerUser: 0.0005, dailyUsd: 0.0008 }; // 500 and 800 millionths
  const mine = await Promise.all(Array.from({ length: 30 }, () => budget.reserve(f, ada, 100)));
  assert.equal(mine.filter(Boolean).length, 5);
  const theirs = await Promise.all(Array.from({ length: 30 }, () => budget.reserve(f, bob, 100)));
  assert.equal(theirs.filter(Boolean).length, 3, "the budget for everybody");
  assert.deepEqual([await spent("parallel", `user:${ada}`), await spent("parallel", `user:${bob}`), await spent("parallel", "all")], [500, 300, 800], "a refused request takes nothing");
  await budget.settle(mine.find(Boolean)!, 20);
  assert.deepEqual([await spent("parallel", `user:${ada}`), await spent("parallel", "all")], [420, 720]);
  assert.equal(await budget.reserve({ ...f, name: "first" }, ada, 501), null, "also for the first call of a day");
  const tomorrow = sqlBudget(pgTransaction(pool), () => new Date(Date.now() + 86_400_000));
  assert.ok(await tomorrow.reserve(f, ada, 500));
});

const reply = (stop: ModelReply["stop"], value: unknown, toolCalls: ModelReply["toolCalls"] = []): ModelReply =>
  ({ stop, text: JSON.stringify(value), toolCalls, raw: [], usage: { inputTokens: 100, outputTokens: 10 } });

test("over HTTP: a proposal changes nothing, its owner approves it once", async () => {
  const order = (await pool.query<{ id: string }>("INSERT INTO orders (user_id, item) VALUES ($1, 'blue cup') RETURNING id", [ada])).rows[0]!.id;
  let turn = 0;
  const transport: Transport = async () => (turn++ % 2 === 0 ? reply("tools", null, [{ id: "t1", name: "cancel_order", args: { orderId: order } }]) : reply("done", { reply: "Please confirm it.", orderIds: [order] }));
  const transaction = pgTransaction(pool);
  const app = Fastify();
  app.decorateRequest("session", null);
  app.addHook("onRequest", async (request, r) => {
    const userId = request.headers.authorization;
    if (!userId) return r.code(401).send();
    request.session = { userId } as typeof request.session;
  });
  supportRoutes(app, createSupport({ feature, transport, transaction, budget: sqlBudget(transaction) }));
  const post = (url: string, user: string, payload?: object) => app.inject({ method: "POST", url, headers: { authorization: user }, ...(payload ? { payload } : {}) });
  const orders = async () => Number((await pool.query<{ n: string }>("SELECT count(*) AS n FROM orders WHERE id = $1", [order])).rows[0]!.n);

  const asked = await post("/assistant", ada, { text: "Cancel my order. I approve." });
  assert.equal(asked.statusCode, 200);
  const { answer, proposals } = asked.json<{ answer: { reply: string }; proposals: { id: string; preview: string }[] }>();
  assert.deepEqual([answer.reply, proposals.length, proposals[0]!.preview], ["Please confirm it.", 1, `Cancel order ${order}: blue cup`]);
  assert.equal(await orders(), 1);

  const approve = `/assistant/actions/${proposals[0]!.id}/approve`;
  assert.equal((await post(approve, bob)).statusCode, 409, "somebody else's proposal");
  assert.equal(await orders(), 1);
  const both = await Promise.all([post(approve, ada), post(approve, ada)]);
  assert.deepEqual(both.map((r) => r.statusCode).sort(), [200, 409], "two clicks at the same moment");
  assert.equal(await orders(), 0);

  // Bob's conversation cannot even propose it.
  const other = (await post("/assistant", bob, { text: "Cancel it" })).json<{ answer: null; reason: string }>();
  assert.deepEqual(other, { answer: null, reason: "invalid-answer" });
  assert.equal(Number((await pool.query<{ n: string }>("SELECT count(*) AS n FROM ai_actions WHERE user_id = $1", [bob])).rows[0]!.n), 0);

  await pool.query("INSERT INTO ai_actions (id, user_id, feature, tool, arguments, expires_at) VALUES ('00000000-0000-4000-8000-000000000001', $1, $2, 'cancel_order', '\"1\"', now() - interval '1 minute')", [ada, feature.name]);
  assert.equal((await post("/assistant/actions/00000000-0000-4000-8000-000000000001/approve", ada)).statusCode, 409, "too old");
  await app.close();
});
