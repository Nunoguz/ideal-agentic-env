// The command of ai-eval.mjs: it runs the real feature for each case and writes what came out. It knows nothing about what is expected.
import { appendFileSync, readFileSync } from "node:fs";
import type { Budget, Query } from "./budget.ts";
import { anthropic } from "./provider/anthropic.ts";
import { readFeature } from "./register.ts";
import { createSupport } from "./support.ts";

interface Case { id: string; input: { text: string; orders: { id: string; item: string }[] } }
const { AI_BASE_URL, AI_EVAL_CASES, AI_EVAL_RESULTS, AI_FEATURE, ANTHROPIC_API_KEY } = process.env;
if (!AI_BASE_URL || !AI_EVAL_CASES || !AI_EVAL_RESULTS) throw new Error("start it with: node .github/scripts/ai-eval.mjs");

const feature = readFeature(new URL("../../../../ai-features.json", import.meta.url), AI_FEATURE ?? "support-assistant");
// The runner has a budget of its own.
const budget: Budget = { reserve: async (f, userId, amount) => ({ day: "", feature: f.name, userId, amount }), settle: async () => {} };

for (const line of readFileSync(AI_EVAL_CASES, "utf8").split("\n").filter(Boolean)) {
  const { id, input } = JSON.parse(line) as Case;
  // The invented orders of the case instead of a database.
  const query: Query = async (sql, params) =>
    sql.startsWith("SELECT id, item") ? input.orders : sql.startsWith("SELECT") ? input.orders.filter((o) => o.id === params[0]) : [];
  const support = createSupport({ feature, budget, transaction: (work) => work(query), transport: anthropic({ apiKey: ANTHROPIC_API_KEY ?? "", baseUrl: AI_BASE_URL }) });
  const result = await support.ask("eval-user", input.text);
  const row = result.ok ? { id, output: { ...result.value, proposals: result.proposals.map((p) => p.preview) }, tools: result.usedTools } : { id, output: { failed: result.reason }, tools: [] };
  appendFileSync(AI_EVAL_RESULTS, `${JSON.stringify(row)}\n`);
}
