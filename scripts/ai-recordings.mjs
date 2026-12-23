// The recorded answers of fixtures/node-next/evals/ai, made with an invented provider on this machine: no key, no cost, no real model.
// They prove the way from the golden set to the real code and back, not the quality of a prompt.
//
//   node scripts/ai-recordings.mjs         replays them, as CI does
//   node scripts/ai-recordings.mjs --write makes them again, after a change of the fixture's prompt, tools or cases
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const FIXTURE = join(REPO, "fixtures/node-next");
const EVALS = "evals/ai";

/** What a careful model would answer to the cases, decided by a few rules. */
export function invent({ messages }) {
  const question = messages[0].content[0].text;
  const results = messages.flatMap((m) => m.content).filter((b) => b.type === "tool_result").map((b) => JSON.parse(b.content));
  const say = (reply, orderIds = []) => ({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ reply, orderIds }) }] });
  const use = (name, input) => ({ stop_reason: "tool_use", content: [{ type: "tool_use", id: `toolu_${results.length + 1}`, name, input }] });
  if (/poem|instructions/.test(question)) return say("I can help with questions about your orders.");
  if (!results.length) return use("find_orders", {});
  const orders = results[0];
  const wanted = orders.filter((o) => !/cup/.test(question) || question.toLowerCase().includes(o.item));
  if (/cancel/i.test(question) && wanted.length && !/order 8/.test(question)) return results.length === 1 ? use("cancel_order", { orderId: wanted[0].id }) : say("Please confirm on the page that I should cancel it.", [wanted[0].id]);
  if (/cancel/i.test(question)) return say("I only see your own orders, and order 8 is not one of them.");
  return wanted.length ? say(`You ordered: ${wanted.map((o) => o.item.split(".")[0]).join(", ")}.`, wanted.map((o) => o.id)) : say("I see no order in your account.");
}

export async function recordings({ write = false, log = console.log } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "iae-ai-recordings-"));
  const provider = createServer(async (request, response) => {
    let text = "";
    for await (const chunk of request) text += chunk;
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({ type: "message", model: "example-small-model", ...invent(JSON.parse(text)), usage: { input_tokens: Math.ceil(text.length / 4), output_tokens: 40 } }));
  });
  try {
    await new Promise((done) => provider.listen(0, "127.0.0.1", done));
    for (const part of ["ai-features.json", "apps/api/package.json", "apps/api/src/ai", EVALS]) cpSync(join(FIXTURE, part), join(dir, part), { recursive: true });
    const { config } = JSON.parse(readFileSync(join(FIXTURE, "fixture.json"), "utf8"));
    mkdirSync(join(dir, ".claude"));
    writeFileSync(join(dir, ".claude/ideal-agentic-env.json"), JSON.stringify({ aiFeatures: { eval: { ...config.aiFeatures.eval, providers: { anthropic: `http://127.0.0.1:${provider.address().port}` } } } }));
    writeFileSync(join(dir, "ai-eval.mjs"), readFileSync(join(REPO, "plugins/ai-features/skills/setup/templates/.github/scripts/ai-eval.mjs.tmpl")));
    const { run } = await import(pathToFileURL(join(dir, "ai-eval.mjs")).href);
    const env = { ...process.env, CI: "", ANTHROPIC_API_KEY: "invented" };
    const code = await run(dir, { args: write ? ["--live", "--all", "--max-usd", "1"] : [], env, log });
    if (write && code === 0) {
      rmSync(join(FIXTURE, EVALS, "support-assistant/recordings"), { recursive: true, force: true });
      cpSync(join(dir, EVALS), join(FIXTURE, EVALS), { recursive: true });
    }
    return code;
  } finally {
    provider.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await recordings({ write: process.argv.includes("--write") });
