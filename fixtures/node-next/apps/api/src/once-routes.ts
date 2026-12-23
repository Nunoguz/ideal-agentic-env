import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { type Answer, hashBody, once, type Query, type Transaction } from "./once.ts";
import { verifyWebhook } from "./webhook-signature.ts";

/** A webhook receiver. `save` parses the event with a schema and stores it for a worker. */
export async function receiveWebhook(
  app: FastifyInstance,
  { path, scope, secrets, transaction, save }: { path: string; scope: string; secrets: string[]; transaction: Transaction; save: (query: Query, event: unknown) => Promise<void> },
) {
  // Its own plugin: the buffer parser applies only to the routes registered here.
  await app.register(async (hooks) => {
    hooks.addContentTypeParser("application/json", { parseAs: "buffer", bodyLimit: 1_000_000 }, (_request, body, done) => done(null, body));
    hooks.post(path, { config: { public: true } }, async (request, reply) => {
      const raw = request.body;
      const id = Buffer.isBuffer(raw) ? verifyWebhook(secrets, request.headers, raw) : null;
      if (!id || !Buffer.isBuffer(raw)) return reply.code(401).send();
      await once(transaction, { scope, key: id, requestHash: hashBody(raw) }, async (query) => {
        await save(query, JSON.parse(raw.toString("utf8")));
        return { status: 204, body: "" };
      });
      return reply.code(204).send();
    });
  });
}

/** Answers a signed-in request that carries an `Idempotency-Key`. The work's answer is JSON. */
export async function answerOnce(request: FastifyRequest, reply: FastifyReply, transaction: Transaction, operation: string, work: (query: Query) => Promise<Answer>) {
  const key = request.headers["idempotency-key"];
  if (typeof key !== "string" || !/^[\x21-\x7e]{1,255}$/.test(key)) return reply.code(400).send({ title: "Send an Idempotency-Key header." });
  // The raw bytes are gone here. The same body always parses to the same text.
  const requestHash = hashBody(Buffer.from(JSON.stringify(request.body ?? null)));
  const result = await once(transaction, { scope: `user:${request.session!.userId}:${operation}`, key, requestHash }, work);
  if (result.kind === "mismatch") return reply.code(422).send({ title: "This Idempotency-Key was used for another request." });
  return reply.code(result.answer.status).type("application/json; charset=utf-8").send(result.answer.body);
}
