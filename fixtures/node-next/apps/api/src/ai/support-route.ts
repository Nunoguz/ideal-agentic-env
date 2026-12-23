import type { FastifyInstance } from "fastify";
import type { createSupport } from "./support.ts";

const askSchema = { body: { type: "object", required: ["text"], additionalProperties: false, properties: { text: { type: "string", minLength: 1, maxLength: 2000 } } } } as const;
const approveSchema = { params: { type: "object", required: ["id"], properties: { id: { type: "string", format: "uuid" } } } } as const;

/** The session check of the application runs before both. The second one is the only way to an effect. */
export function supportRoutes(app: FastifyInstance, support: ReturnType<typeof createSupport>) {
  app.post<{ Body: { text: string } }>("/assistant", { schema: askSchema }, async (request, reply) => {
    const gone = new AbortController(); // a closed page stops the next call, and its cost
    reply.raw.once("close", () => gone.abort());
    const result = await support.ask(request.session!.userId, request.body.text, gone.signal);
    // No answer is a normal result: the page offers the order list and the contact form.
    return result.ok ? { answer: result.value, proposals: result.proposals } : { answer: null, reason: result.reason };
  });
  app.post<{ Params: { id: string } }>("/assistant/actions/:id/approve", { schema: approveSchema }, async (request, reply) => {
    const done = await support.approve(request.params.id, request.session!.userId);
    return done ?? reply.code(409).send({ error: "not-open" });
  });
}
