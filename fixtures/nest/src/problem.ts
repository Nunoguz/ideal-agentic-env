import { STATUS_CODES } from "node:http";
import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger, type StandardSchemaValidationPipeOptions } from "@nestjs/common";
import type { FastifyReply } from "fastify";

/** Thrown by services, which know nothing about HTTP except this number. */
export class DomainError extends Error {
  constructor(readonly status: 403 | 404 | 409 | 422, readonly code: string) {
    super(code);
  }
}

class InvalidInput extends HttpException {
  constructor(readonly errors: Record<string, string>) {
    super("Invalid input", 400);
  }
}

/** One code per field: `{ "name": "too_small" }`. */
export const invalidInput: StandardSchemaValidationPipeOptions["exceptionFactory"] = (issues) =>
  new InvalidInput(Object.fromEntries(issues.map((i) => [(i.path ?? []).map((p) => String(typeof p === "object" ? p.key : p)).join(".") || "input", (i as { code?: string }).code ?? "invalid"])));

/** Every failure becomes RFC 9457 problem details. The text of an unknown error goes to the log only. */
@Catch()
export class ProblemFilter implements ExceptionFilter {
  private readonly log = new Logger(ProblemFilter.name);

  catch(error: unknown, host: ArgumentsHost) {
    const status = error instanceof HttpException ? error.getStatus() : error instanceof DomainError ? error.status : 500;
    if (status >= 500) this.log.error(error);
    const problem = {
      type: "about:blank",
      status,
      title: STATUS_CODES[status] ?? "Error",
      ...(error instanceof DomainError ? { code: error.code } : {}),
      ...(error instanceof InvalidInput ? { errors: error.errors } : {}),
    };
    void host.switchToHttp().getResponse<FastifyReply>().code(status).type("application/problem+json").send(JSON.stringify(problem));
  }
}
