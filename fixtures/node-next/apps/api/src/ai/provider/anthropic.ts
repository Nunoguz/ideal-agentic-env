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
