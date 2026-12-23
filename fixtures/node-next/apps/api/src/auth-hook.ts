import cookie from "@fastify/cookie";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { isCrossSiteChange } from "./request-guards.ts";
import type { createSessions, Session } from "./sessions.ts";

declare module "fastify" {
  interface FastifyRequest { session: Session | null }
  interface FastifyContextConfig { public?: boolean }
}

const COOKIE = "__Host-session";
const cookieOptions = { path: "/", secure: true, httpOnly: true, sameSite: "lax", maxAge: 90 * 24 * 3600 } as const;

/**
 * Call it on the root instance before any route: a new route is then closed until it says `config: { public: true }`.
 * The `await` matters: without it this hook runs before the one that reads the cookies.
 */
export async function requireSessions(app: FastifyInstance, sessions: ReturnType<typeof createSessions>, publicOrigin: string) {
  await app.register(cookie);
  app.decorateRequest("session", null);
  app.addHook("onRequest", async (request, reply) => {
    const id = request.cookies[COOKIE];
    if (id && isCrossSiteChange(request.method, request.headers, publicOrigin)) return reply.code(403).send();
    request.session = await sessions.read(id);
    if (!request.session && !request.routeOptions.config?.public) return reply.code(401).send();
  });
  return {
    /** After verifyPassword or the OpenID Connect callback. The browser's old session ends. */
    async signIn(request: FastifyRequest, reply: FastifyReply, userId: string) {
      reply.setCookie(COOKIE, await sessions.start(userId, request.cookies[COOKIE]), cookieOptions);
    },
    async signOut(request: FastifyRequest, reply: FastifyReply) {
      const id = request.cookies[COOKIE];
      if (id) await sessions.end(id);
      reply.clearCookie(COOKIE, cookieOptions);
    },
  };
}
