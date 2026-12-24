import { randomUUID } from "node:crypto";
import type { Query, Transaction } from "./budget.ts";
import type { Feature } from "./register.ts";

export interface Context { userId: string; query: Query }
export interface Tool<A = unknown> {
  description: string;
  jsonSchema: object;
  /** Throws on anything that is not exactly the arguments. */
  parse(args: unknown): A;
  /** The effect or the read, with the rights of the signed-in user: every statement names the user. */
  run(args: A, context: Context): Promise<unknown>;
  /** Needed with approval "user": what the person reads before saying yes, from the database, not from the model. */
  preview?(args: A, context: Context): Promise<string>;
}
/** Its message goes back to the model. Everything else that is thrown ends the request. */
export class ToolError extends Error {}
export interface Proposal { id: string; tool: string; preview: string }
export interface Tools {
  specs: { name: string; description: string; jsonSchema: object }[];
  call(name: string, args: unknown, userId: string): Promise<{ content: unknown; isError: boolean; proposal?: Proposal }>;
  /** From a separate request of the signed-in user, never from the conversation. Null: not theirs, done already, or too old. */
  approve(id: string, userId: string): Promise<{ tool: string; result: unknown } | null>;
}

const APPROVAL_MS = 15 * 60_000;

/** `tools` must be exactly those of the register: a tool nobody reviewed stops the start. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each tool has its own argument type
export function createTools(feature: Feature, tools: Record<string, Tool<any>>, transaction: Transaction, now = () => new Date()): Tools {
  const names = Object.keys(tools).sort();
  if (names.join() !== Object.keys(feature.tools).sort().join()) throw new Error(`ai-features.json and the code name different tools for ${feature.name}`);
  const needsApproval = (name: string) => feature.tools[name]!.effect === "write" && feature.tools[name]!.approval !== "none";
  for (const name of names) if (needsApproval(name) && !tools[name]!.preview) throw new Error(`${name} needs a preview for the person who approves it`);

  return {
    specs: names.map((name) => ({ name, description: tools[name]!.description, jsonSchema: tools[name]!.jsonSchema })),

    async call(name, input, userId) {
      const tool = names.includes(name) ? tools[name]! : null;
      if (!tool) return { content: "There is no such tool.", isError: true };
      let args: unknown;
      try {
        args = tool.parse(input);
      } catch {
        return { content: "Wrong arguments.", isError: true };
      }
      try {
        return await transaction(async (query) => {
          if (!needsApproval(name)) return { content: await tool.run(args, { userId, query }), isError: false };
          const proposal = { id: randomUUID(), tool: name, preview: await tool.preview!(args, { userId, query }) };
          // As the model sent it: approve() reads it with the same parse.
          await query("INSERT INTO ai_actions (id, user_id, feature, tool, arguments, expires_at) VALUES ($1, $2, $3, $4, $5, $6)", [
            proposal.id, userId, feature.name, name, JSON.stringify(input), new Date(now().getTime() + APPROVAL_MS).toISOString(),
          ]);
          return { content: "Not done yet. The user sees it now and decides.", isError: false, proposal };
        });
      } catch (error) {
        if (error instanceof ToolError) return { content: error.message, isError: true };
        throw error;
      }
    },

    approve(id, userId) {
      return transaction(async (query) => {
        const at = now().toISOString();
        // Two clicks at the same moment: the second waits here and then finds nothing. A failing effect rolls this back too.
        const [row] = await query(
          "UPDATE ai_actions SET done_at = $1 WHERE id = $2 AND user_id = $3 AND feature = $4 AND done_at IS NULL AND expires_at > $1 RETURNING tool, arguments",
          [at, id, userId, feature.name],
        );
        const tool = row && names.includes(String(row.tool)) ? tools[String(row.tool)]! : null;
        if (!row || !tool) return null;
        return { tool: String(row.tool), result: await tool.run(tool.parse(JSON.parse(String(row.arguments))), { userId, query }) };
      });
    },
  };
}
