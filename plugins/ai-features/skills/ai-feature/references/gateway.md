# The gateway

The one way to a model. It applies the register to every call: input size, output tokens, one deadline for the whole request, the number of calls, the budget. The files are compiled in
strict mode and tested on Node 24 against a server that speaks like the provider, the budget on PostgreSQL with parallel requests. **They were not run against a real provider.** They need no package.
Copy them into `src/ai/`; for another language see `other-stacks.md`.

## The register at run time

```ts file=node-next/apps/api/src/ai/register.ts
import { readFileSync } from "node:fs";

export interface ToolRule { effect: "read" | "write"; approval?: "user" | "none" }
export interface Feature {
  name: string;
  model: { provider: string; id: string; usdPerMillionInput: number; usdPerMillionOutput: number };
  maxInputBytes: number;
  maxOutputTokens: number;
  timeoutMs: number;
  maxCalls: number;
  dailyUsd: number;
  dailyUsdPerUser: number;
  tools: Record<string, ToolRule>;
}

const LIMITS = ["maxInputBytes", "maxOutputTokens", "timeoutMs", "maxCalls", "dailyUsd", "dailyUsdPerUser"] as const;

/** Reads one feature of ai-features.json when the service starts. A missing limit stops the start: it would be no limit at all. */
export function readFeature(file: string | URL, name: string): Feature {
  const register = JSON.parse(readFileSync(file, "utf8")) as { models: Record<string, Feature["model"]>; features: Record<string, Omit<Feature, "model"> & { model: string }> };
  const entry = register.features[name];
  const model = register.models[entry?.model ?? ""];
  if (!entry || !model) throw new Error(`ai-features.json has no feature "${name}" with a model`);
  for (const key of LIMITS) if (!(Number.isFinite(entry[key]) && entry[key] > 0)) throw new Error(`ai-features.json: ${name}.${key} is not set`);
  for (const key of ["usdPerMillionInput", "usdPerMillionOutput"] as const) if (!(Number.isFinite(model[key]) && model[key] >= 0)) throw new Error(`ai-features.json: ${entry.model}.${key} is not set`);
  return { ...entry, name, model, tools: entry.tools ?? {} };
}

/** Millionths of a dollar, rounded up: whole numbers add up exactly. */
export const microUsd = (model: Feature["model"], inputTokens: number, outputTokens: number) =>
  Math.ceil(inputTokens * model.usdPerMillionInput + outputTokens * model.usdPerMillionOutput);
```

## The budget

A counter that is read, compared and then written lets parallel requests pass together. Here the comparison is inside the statement.

```sql file=node-next/apps/api/migrations/0006_ai.sql
-- What today's model calls cost, in millionths of a dollar. scope: 'all', or 'user:<id>'.
CREATE TABLE ai_spend (
  day       date NOT NULL,
  feature   text NOT NULL,
  scope     text NOT NULL,
  micro_usd bigint NOT NULL,
  PRIMARY KEY (day, feature, scope)
);

-- What a model proposed and a person has not approved yet.
CREATE TABLE ai_actions (
  id         uuid PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  feature    text NOT NULL,
  tool       text NOT NULL,
  arguments  text NOT NULL,
  expires_at timestamptz NOT NULL,
  done_at    timestamptz
);
CREATE INDEX ai_actions_user_id_idx ON ai_actions (user_id);
```

```ts file=node-next/apps/api/src/ai/budget.ts
import type { Feature } from "./register.ts";

/** Runs SQL in the open transaction and returns the rows. */
export type Query = (sql: string, params: unknown[]) => Promise<Record<string, unknown>[]>;
/** Begins, runs the work, commits; rolls back when the work throws. */
export type Transaction = <T>(work: (query: Query) => Promise<T>) => Promise<T>;
export interface Reservation { day: string; feature: string; userId: string; amount: number }
export interface Budget {
  /** Takes the worst case off today's budget, or returns null when it does not fit. */
  reserve(feature: Feature, userId: string, amount: number): Promise<Reservation | null>;
  /** Replaces the reserved amount with the real one. Without this call the reservation stays, which is right for a call that may have been billed. */
  settle(reservation: Reservation, actual: number): Promise<void>;
}

class OverBudget extends Error {}

/** One row per day, feature and user, and one for everybody. The condition is inside the statement: parallel requests cannot pass it together. */
export function sqlBudget(transaction: Transaction, now = () => new Date()): Budget {
  const add = (query: Query, r: Omit<Reservation, "amount">, scope: string, amount: number, limit: number) =>
    query(
      `INSERT INTO ai_spend (day, feature, scope, micro_usd) VALUES ($1, $2, $3, $4)
       ON CONFLICT (day, feature, scope) DO UPDATE SET micro_usd = ai_spend.micro_usd + excluded.micro_usd
       WHERE ai_spend.micro_usd + excluded.micro_usd <= $5
       RETURNING scope`,
      [r.day, r.feature, scope, amount, limit],
    );
  return {
    async reserve(feature, userId, amount) {
      const [perUser, all] = [Math.floor(feature.dailyUsdPerUser * 1e6), Math.floor(feature.dailyUsd * 1e6)];
      if (amount > perUser || amount > all) return null; // the first row of a day is inserted without the condition
      const reservation = { day: now().toISOString().slice(0, 10), feature: feature.name, userId, amount };
      try {
        // Always the user first, then everybody: the same order in every request, so none waits for another in a circle.
        await transaction(async (query) => {
          if (!(await add(query, reservation, `user:${userId}`, amount, perUser)).length) throw new OverBudget();
          if (!(await add(query, reservation, "all", amount, all)).length) throw new OverBudget();
        });
        return reservation;
      } catch (error) {
        if (error instanceof OverBudget) return null;
        throw error;
      }
    },
    async settle({ day, feature, userId, amount }, actual) {
      await transaction(async (query) => {
        for (const scope of [`user:${userId}`, "all"])
          await query("UPDATE ai_spend SET micro_usd = micro_usd + $1 WHERE day = $2 AND feature = $3 AND scope = $4", [actual - amount, day, feature, scope]);
      });
    },
  };
}
```

With `pg`: `transaction` is `pgTransaction(pool)` of stack-node's `service-feature` (webhooks). SQL Server and MySQL: insert the row when it is missing, then `UPDATE … SET micro_usd = micro_usd + @a WHERE …
AND micro_usd + @a <= @limit` and look at the number of changed rows.

A crash between the reservation and the settlement leaves the reservation. That is the safe side, and it is gone tomorrow. Days are UTC.

## One request

```ts file=node-next/apps/api/src/ai/gateway.ts
import type { Budget } from "./budget.ts";
import { microUsd, type Feature } from "./register.ts";
import type { Proposal, Tools } from "./tools.ts";

export interface ToolCall { id: string; name: string; args: unknown }
export type Message =
  | { role: "user"; text: string; data: { source: string; content: unknown }[] }
  | { role: "model"; raw: unknown } // the provider's own answer, sent back unchanged
  | { role: "tools"; results: { id: string; content: unknown; isError: boolean }[] };
export interface ModelRequest {
  model: string;
  system: string;
  messages: Message[];
  tools: { name: string; description: string; jsonSchema: object }[];
  answerSchema: object;
  maxOutputTokens: number;
  signal: AbortSignal;
}
export interface ModelReply {
  /** Only "done" and "tools" are complete answers. A reason the adapter does not know is "other". */
  stop: "done" | "tools" | "cut-off" | "refused" | "other";
  text: string;
  toolCalls: ToolCall[];
  raw: unknown;
  usage: { inputTokens: number; outputTokens: number };
}
/** One per provider, in provider/. It makes one HTTP call, without retries of its own, and stops when the signal says so. */
export type Transport = (request: ModelRequest) => Promise<ModelReply>;

export interface Question<T> {
  userId: string;
  /** Written by you. Never put values from users into it. */
  system: string;
  text: string;
  /** Content from others: documents, mail, records. */
  data?: { source: string; content: unknown }[];
  /** `parse` throws on anything that is not exactly the answer. With zod: z.toJSONSchema(schema) and schema.parse. */
  answer: { jsonSchema: object; parse(value: unknown): T };
  tools?: Tools;
  signal?: AbortSignal;
}
export type Failure = "too-long" | "over-budget" | "too-slow" | "too-many-calls" | "provider-error" | "invalid-answer" | "cut-off" | "refused" | "other";
export type Result<T> = { ok: true; value: T; proposals: Proposal[]; usedTools: string[] } | { ok: false; reason: Failure };
/** Numbers and names only: no prompt, no answer, no user. */
export interface CallLog { feature: string; model: string; outcome: string; ms: number; inputTokens?: number; outputTokens?: number }

const MAX_TOOL_CALLS = 10;

/** Rejects when the signal fires, also when the work ignores the signal. */
function until<T>(signal: AbortSignal, work: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason as Error);
    if (signal.aborted) return void (work.catch(() => {}), stop());
    signal.addEventListener("abort", stop, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}

/** The only way to a model. Every limit of the register applies to the whole request, tool calls included. */
export async function ask<T>(deps: { transport: Transport; budget: Budget; log?: (entry: CallLog) => void }, feature: Feature, question: Question<T>): Promise<Result<T>> {
  const deadline = AbortSignal.timeout(feature.timeoutMs);
  const signal = question.signal ? AbortSignal.any([deadline, question.signal]) : deadline;
  const { system, tools } = question;
  const messages: Message[] = [{ role: "user", text: question.text, data: question.data ?? [] }];
  const proposals: Proposal[] = [];
  const usedTools: string[] = [];

  for (let call = 1; call <= feature.maxCalls; call++) {
    const content = { system, messages, tools: tools?.specs ?? [], answerSchema: question.answer.jsonSchema };
    // A token of text is at least one byte, so the bytes are the most the input can cost.
    const bytes = Buffer.byteLength(JSON.stringify(content));
    if (bytes > feature.maxInputBytes) return { ok: false, reason: "too-long" };
    const reservation = await deps.budget.reserve(feature, question.userId, microUsd(feature.model, bytes, feature.maxOutputTokens));
    if (!reservation) return { ok: false, reason: "over-budget" };

    const started = Date.now();
    const log = (outcome: string, usage?: ModelReply["usage"]) => deps.log?.({ feature: feature.name, model: feature.model.id, outcome, ms: Date.now() - started, ...usage });
    let reply: ModelReply;
    try {
      reply = await until(signal, deps.transport({ ...content, model: feature.model.id, maxOutputTokens: feature.maxOutputTokens, signal }));
    } catch {
      // The provider may have billed it: the reservation stays.
      const reason = signal.aborted ? "too-slow" : "provider-error";
      log(reason);
      return { ok: false, reason };
    }
    await deps.budget.settle(reservation, microUsd(feature.model, reply.usage.inputTokens, reply.usage.outputTokens));
    log(reply.stop, reply.usage);

    // Why it stopped comes first: cut-off JSON can still parse, and a cut-off tool call can still run.
    if (reply.stop === "done") {
      try {
        return { ok: true, value: question.answer.parse(JSON.parse(reply.text)), proposals, usedTools };
      } catch {
        return { ok: false, reason: "invalid-answer" };
      }
    }
    if (reply.stop !== "tools") return { ok: false, reason: reply.stop };
    if (!tools || usedTools.length + reply.toolCalls.length > MAX_TOOL_CALLS) return { ok: false, reason: "too-many-calls" };
    if (call === feature.maxCalls) break; // nobody would read the results

    const results: Extract<Message, { role: "tools" }>["results"] = [];
    for (const { id, name, args } of reply.toolCalls) {
      if (signal.aborted) return { ok: false, reason: "too-slow" };
      const outcome = await tools.call(name, args, question.userId);
      usedTools.push(name);
      if (outcome.proposal) proposals.push(outcome.proposal);
      results.push({ id, content: outcome.content, isError: outcome.isError });
    }
    messages.push({ role: "model", raw: reply.raw }, { role: "tools", results });
  }
  return { ok: false, reason: "too-many-calls" };
}
```

Decisions in it that are easy to undo by accident:

- **No automatic retry.** A retry is another billed call, and it eats the user's time. When you need one, let it count as a call of the loop, and only for 429 and 5xx.
- **`until` races the provider.** An SDK that ignores the signal still cannot keep the user waiting.
- **The reservation stays after a timeout.** The provider may have worked, and billed.
- **An unknown stop reason is a failure.** Providers add new ones.

## One provider

The adapter translates. It has no limits of its own, and no retries. `providers.md` has the field names for others.

```ts file=node-next/apps/api/src/ai/provider/anthropic.ts
import type { Message, ModelReply, Transport } from "../gateway.ts";

interface Block { type: string; text?: string; id?: string; name?: string; input?: unknown }
interface Body { stop_reason: string; content: Block[]; usage: { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null } }

const STOP: Record<string, ModelReply["stop"]> = {
  end_turn: "done", stop_sequence: "done", tool_use: "tools", max_tokens: "cut-off", model_context_window_exceeded: "cut-off", refusal: "refused",
};

const content = (message: Message) => {
  if (message.role === "model") return { role: "assistant", content: message.raw };
  if (message.role === "tools")
    return { role: "user", content: message.results.map((r) => ({ type: "tool_result", tool_use_id: r.id, content: JSON.stringify(r.content), is_error: r.isError })) };
  // JSON keeps the content of others apart from the question: a quote in it cannot end the string.
  return { role: "user", content: [{ type: "text", text: message.text }, ...message.data.map((d) => ({ type: "text", text: JSON.stringify({ document: d }) }))] };
};

/** The Messages API (checked 2026-12-23). `baseUrl` is changed only by tests and by the eval runner. */
export function anthropic({ apiKey, baseUrl = "https://api.anthropic.com" }: { apiKey: string; baseUrl?: string }): Transport {
  return async (request) => {
    const response = await fetch(`${baseUrl}/v1/messages`, {
      method: "POST",
      redirect: "error",
      signal: request.signal,
      headers: { "content-type": "application/json", "anthropic-version": "2026-10-21", "x-api-key": apiKey },
      body: JSON.stringify({
        model: request.model,
        max_tokens: request.maxOutputTokens,
        system: request.system,
        messages: request.messages.map(content),
        ...(request.tools.length ? { tools: request.tools.map((t) => ({ name: t.name, description: t.description, strict: true, input_schema: t.jsonSchema })) } : {}),
        output_config: { format: { type: "json_schema", schema: request.answerSchema } },
      }),
    });
    // The error's text can quote the prompt: the status is enough for a log.
    if (!response.ok) throw new Error(`the provider answered ${response.status}`);
    const body = (await response.json()) as Body;
    const u = body.usage;
    return {
      stop: STOP[body.stop_reason] ?? "other",
      text: body.content.findLast((b) => b.type === "text")?.text ?? "",
      toolCalls: body.content.filter((b) => b.type === "tool_use").map((b) => ({ id: b.id!, name: b.name!, args: b.input })),
      raw: body.content,
      // Writing to the prompt cache costs up to twice the input price. A read costs less than counted here.
      usage: { inputTokens: u.input_tokens + 2 * (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), outputTokens: u.output_tokens },
    };
  };
}
```

The official SDK instead of `fetch`: `new Anthropic({ maxRetries: 0 })` and `client.messages.create({ … }, { signal, timeout })`. Without `maxRetries: 0` it tries again by itself, and the
gateway counts one call where three were made.

## Personal data

```ts file=node-next/apps/api/src/ai/mask.ts
const PATTERNS: [string, RegExp][] = [
  ["EMAIL", /[\p{L}\d._%+-]+@[\p{L}\d-]+(?:\.[\p{L}\d-]+)+/gu],
  ["IBAN", /\b[A-Z]{2}\d{2}(?: ?[A-Z\d]{4}){2,7}(?: ?[A-Z\d]{1,3})?\b/g],
  ["NUMBER", /(?<![\w-])\+?\(?\d(?:[ ().-]{0,2}\d){9,18}(?![\w-])/g], // phone, card and identity numbers: ten digits or more
];

/** Replaces addresses and long numbers before a text goes to a provider. It does not find names: do not send what the task does not need. */
export function mask(text: string) {
  const values = new Map<string, string>();
  let masked = text;
  for (const [kind, pattern] of PATTERNS)
    masked = masked.replace(pattern, (value) => {
      const known = [...values].find(([, v]) => v === value)?.[0];
      const placeholder = known ?? `[${kind}_${values.size + 1}]`;
      values.set(placeholder, value);
      return placeholder;
    });
  /** Puts the values back, for the same user only. */
  const restore = (answer: string) => answer.replace(/\[(?:EMAIL|IBAN|NUMBER)_\d+\]/g, (p) => values.get(p) ?? p);
  return { text: masked, restore };
}
```

It finds what has a form. Names, streets and stories stay in the text: the first protection is not to send them.

## Tests

`apps/api/test/ai.test.ts` in this repository's `fixtures/node-next` has them all; write the same for your feature.

- The request carries the model and the output limit of the register.
- Cut off, refused, filtered, unknown stop reason: not used, even when the text is valid, and no tool runs.
- Not JSON, a field too many, a wrong type, too long, empty, a link, an id of somebody else.
- The provider never answers, answers 429, 500: the user gets a result in time, there is one call, the reservation stays.
- Input above the limit in bytes: no call.
- Parallel requests at the end of the budget: exactly as many calls as fit.
- No log line with the prompt, the answer or the user.
