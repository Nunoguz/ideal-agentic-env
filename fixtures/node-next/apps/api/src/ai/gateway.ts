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
