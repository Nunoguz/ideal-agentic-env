import "reflect-metadata";
import helmet from "@fastify/helmet";
import { ConsoleLogger, StandardSchemaSerializerInterceptor, StandardSchemaValidationPipe } from "@nestjs/common";
import { NestFactory, Reflector } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import { AppModule, type Deps } from "./app.module.js";
import type { Config } from "./config.js";
import { invalidInput, ProblemFilter } from "./problem.js";

/** Used by main.ts, by the tests and for the OpenAPI document, so all of them see the same pipes, guards and filters. */
export async function createApp(config: Config, deps: Deps, logger: ConsoleLogger | false = new ConsoleLogger({ json: true, logLevels: ["error", "warn", "log", "debug"] })) {
  const adapter = new FastifyAdapter({ bodyLimit: 1_048_576, requestTimeout: 10_000, trustProxy: config.TRUSTED_PROXY ?? false });
  const app = await NestFactory.create<NestFastifyApplication>(AppModule.register(deps), adapter, { logger, abortOnError: false });
  app.useGlobalPipes(new StandardSchemaValidationPipe({ exceptionFactory: invalidInput }));
  app.useGlobalInterceptors(new StandardSchemaSerializerInterceptor(app.get(Reflector)));
  app.useGlobalFilters(new ProblemFilter());
  await app.register(helmet);
  if (config.CORS_ORIGINS.length) app.enableCors({ origin: config.CORS_ORIGINS, credentials: true });
  app.enableShutdownHooks();
  return app;
}
