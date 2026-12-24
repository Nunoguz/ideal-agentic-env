# NestJS service reference layout

NestJS 12 on Fastify with zod schemas. This plugin's CI compiles the files in strict mode and tests them over HTTP. NestJS 11 has no
`schema` option on `@Body`: there use `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })` with class DTOs.

```
<service>/
├── package.json              # scripts: typecheck, build, test, openapi:generate, start
├── tsconfig.json
└── src/
    ├── main.ts               # config, dependencies, listen
    ├── config.ts             # parses process.env once
    ├── app.ts                # createApp(config, deps): the same application for main, tests and the OpenAPI document
    ├── app.module.ts         # global guards, health checks
    ├── auth.ts               # closed by default, @Public(), @UserId()
    ├── problem.ts            # errors and the problem+json filter
    ├── answers.ts            # status and schema of an answer
    ├── openapi.ts            # writes openapi.json
    └── items/                # one folder per feature module
        ├── items.module.ts
        ├── items.controller.ts
        └── items.service.ts
```

`nest new` creates the project (ask first, it downloads packages); then replace its files with these. Keep the test runner it chose.

## tsconfig.json

```json file=nest/tsconfig.json
{
  "compilerOptions": {
    "target": "es2023",
    "lib": ["es2023"],
    "types": ["node"],
    "module": "nodenext",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true,
    "skipLibCheck": true,
    "rootDir": ".",
    "outDir": "dist"
  },
  "include": ["src", "test"]
}
```

## Pitfalls that give no error

- **A `schema` on `@Body`, `@Query` or `@Param` does nothing until `StandardSchemaValidationPipe` is registered,** and a parameter without a
  schema is passed on as it came.
- **`import type` for an injected class:** it compiles, and Nest cannot find the dependency at startup. Interfaces cannot be injected; use an
  abstract class or a token.
- **Global guards with `app.useGlobalGuards`** cannot inject anything and are missing in a test that builds the module itself. Use `APP_GUARD`.
- **Without `trustProxy`** all clients share the proxy's address, and the rate limit stops everybody at once. With `trustProxy: true` every client
  can choose its address. Name the proxy.
- **Without `enableShutdownHooks()`** `onApplicationShutdown` never runs after SIGTERM.

## config.ts

```ts file=nest/src/config.ts
import { z } from "zod";

const Env = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(["error", "warn", "log", "debug"]).default("log"),
  /** The address of the reverse proxy. Without it every client looks like the proxy to the rate limit. */
  TRUSTED_PROXY: z.string().optional(),
  CORS_ORIGINS: z.string().default("").transform((s) => s.split(",").map((o) => o.trim()).filter(Boolean)),
});
export type Config = z.infer<typeof Env>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = Env.safeParse(env);
  // Names only: values may be secrets.
  if (!parsed.success) throw new Error(`invalid configuration: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}`);
  return parsed.data;
}
```

## problem.ts

```ts file=nest/src/problem.ts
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
```

## auth.ts

`Sessions` gets the code of the `service-feature` skill (`auth-stack.md`), with its cross-site check for cookies.

```ts file=nest/src/auth.ts
import { type CanActivate, createParamDecorator, type ExecutionContext, Injectable, SetMetadata, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { FastifyRequest } from "fastify";

interface SignedIn { userId: string }
type Request = FastifyRequest & { signedIn?: SignedIn };

/** Reads the session or the token of a request. An abstract class, because an interface cannot be injected. */
export abstract class Sessions {
  abstract read(request: FastifyRequest): Promise<SignedIn | null>;
}

const PUBLIC = "public";
/** For routes that need no session. Every other route is closed. */
export const Public = () => SetMetadata(PUBLIC, true);

/** Registered with APP_GUARD, so a new controller is closed without anybody remembering it. */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly sessions: Sessions) {}

  async canActivate(context: ExecutionContext) {
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, [context.getHandler(), context.getClass()])) return true;
    const request = context.switchToHttp().getRequest<Request>();
    const session = await this.sessions.read(request);
    if (!session) throw new UnauthorizedException();
    request.signedIn = session;
    return true;
  }
}

/** The signed-in user's id, never one from the request's body or address. */
export const UserId = createParamDecorator((_: unknown, context: ExecutionContext): string => {
  const { signedIn } = context.switchToHttp().getRequest<Request>();
  if (!signedIn) throw new UnauthorizedException(); // a public route that asks for the user
  return signedIn.userId;
});
```

## answers.ts

```ts file=nest/src/answers.ts
import { applyDecorators, HttpCode, SerializeOptions } from "@nestjs/common";
import { ApiResponse } from "@nestjs/swagger";
import type { z } from "zod";

/** The status and schema of the answer: for the serializer, which drops every other field, and for the OpenAPI document. */
export const Answers = (status: number, schema?: z.ZodType) =>
  applyDecorators(HttpCode(status), ...(schema ? [SerializeOptions({ schema }), ApiResponse({ status, standardSchema: schema })] : [ApiResponse({ status })]));
```

## A feature module

```ts file=nest/src/items/items.service.ts
import { Injectable } from "@nestjs/common";
import { DomainError } from "../problem.js";

export interface Item { id: string; ownerId: string; name: string }

/** Data access. Every method takes the owner, so no query can forget the check. */
export abstract class ItemsRepository {
  abstract find(ownerId: string, after: string | undefined, limit: number): Promise<Item[]>;
  abstract findOne(ownerId: string, id: string): Promise<Item | null>;
  /** Null when the owner already has an item with this name (a unique constraint, not a query before the insert). */
  abstract insert(ownerId: string, name: string): Promise<Item | null>;
}

@Injectable()
export class ItemsService {
  constructor(private readonly items: ItemsRepository) {}

  async list(ownerId: string, after: string | undefined, limit: number) {
    const found = await this.items.find(ownerId, after, limit + 1);
    const items = found.slice(0, limit);
    return { items, next: found.length > limit ? items.at(-1)!.id : null };
  }

  async get(ownerId: string, id: string) {
    const item = await this.items.findOne(ownerId, id);
    if (!item) throw new DomainError(404, "item-not-found"); // also for somebody else's item
    return item;
  }

  async create(ownerId: string, name: string) {
    const item = await this.items.insert(ownerId, name);
    if (!item) throw new DomainError(409, "item-exists");
    return item;
  }
}
```

```ts file=nest/src/items/items.controller.ts
import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { z } from "zod";
import { Answers } from "../answers.js";
import { UserId } from "../auth.js";
import { ItemsService } from "./items.service.js";

const item = z.object({ id: z.uuid(), name: z.string() });
const itemPage = z.object({ items: z.array(item), next: z.uuid().nullable() });
const newItem = z.strictObject({ name: z.string().trim().min(1).max(120) });
const pageQuery = z.object({ after: z.uuid().optional(), limit: z.coerce.number().int().min(1).max(100).default(20) });

/** Every `@Body`, `@Query` and `@Param` has a schema: without one Nest passes the raw value on and says nothing. */
@Controller("items")
export class ItemsController {
  constructor(private readonly items: ItemsService) {}

  @Get()
  @Answers(200, itemPage)
  listItems(@UserId() userId: string, @Query({ schema: pageQuery }) query: z.infer<typeof pageQuery>) {
    return this.items.list(userId, query.after, query.limit);
  }

  @Get(":id")
  @Answers(200, item)
  getItem(@UserId() userId: string, @Param("id", { schema: z.uuid() }) id: string) {
    return this.items.get(userId, id);
  }

  @Post()
  @Answers(201, item)
  createItem(@UserId() userId: string, @Body({ schema: newItem }) body: z.infer<typeof newItem>) {
    return this.items.create(userId, body.name);
  }
}
```

```ts file=nest/src/items/items.module.ts
import { type DynamicModule, Module } from "@nestjs/common";
import { ItemsController } from "./items.controller.js";
import { ItemsRepository, ItemsService } from "./items.service.js";

@Module({})
export class ItemsModule {
  static register(items: ItemsRepository): DynamicModule {
    // Export only what other modules may use: never the repository.
    return { module: ItemsModule, controllers: [ItemsController], providers: [ItemsService, { provide: ItemsRepository, useValue: items }], exports: [ItemsService] };
  }
}
```

## app.module.ts

```ts file=nest/src/app.module.ts
import { Controller, type DynamicModule, Get, Inject, Module, ServiceUnavailableException } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { Answers } from "./answers.js";
import { Public, SessionGuard, Sessions } from "./auth.js";
import { ItemsModule } from "./items/items.module.js";
import type { ItemsRepository } from "./items/items.service.js";

/** What the service needs from outside. A test passes its own. */
export interface Deps {
  sessions: Sessions;
  items: ItemsRepository;
  /** One cheap query against each dependency. */
  ping(): Promise<void>;
  close(): Promise<void>;
}
const DEPS = "DEPS";

@Public()
@Controller("health")
class HealthController {
  constructor(@Inject(DEPS) private readonly deps: Deps) {}

  @Get("live")
  @Answers(200)
  live() {
    return { status: "ok" };
  }

  @Get("ready")
  @Answers(200)
  async ready() {
    await this.deps.ping().catch(() => { throw new ServiceUnavailableException(); });
    return { status: "ok" };
  }
}

@Module({})
export class AppModule {
  constructor(@Inject(DEPS) private readonly deps: Deps) {}

  static register(deps: Deps): DynamicModule {
    return {
      module: AppModule,
      imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]), ItemsModule.register(deps.items)],
      controllers: [HealthController],
      providers: [
        { provide: DEPS, useValue: deps },
        { provide: Sessions, useValue: deps.sessions },
        // In this order: first the rate limit, then the session.
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: SessionGuard },
      ],
    };
  }

  /** After the last request has been answered. */
  onApplicationShutdown() {
    return this.deps.close();
  }
}
```

## app.ts

```ts file=nest/src/app.ts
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
```

`main.ts` calls `loadConfig()`, creates the real dependencies, and then `createApp` and `listen(config.PORT, "0.0.0.0")`.

## openapi.ts

Set `apiContract.generate` to `npm run openapi:generate`; the script builds and runs this file. `memoryDeps` stands for dependencies without a
database, the same ones the tests use.

```ts file=nest/src/openapi.ts
import { writeFileSync } from "node:fs";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { memoryDeps } from "./memory-deps.js";

/** The method's name is the operation's id: generated clients call it `createItem`, and it stays when a controller is renamed. */
export const openApiDocument = (app: NestFastifyApplication) =>
  SwaggerModule.createDocument(app, new DocumentBuilder().setTitle("Fixture").setVersion("1").build(), { operationIdFactory: (_controller, method) => method });

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = await createApp(loadConfig({}), memoryDeps(), false);
  await app.init();
  writeFileSync("openapi.json", `${JSON.stringify(openApiDocument(app), null, 2)}\n`);
  await app.close();
}
```

## Tests

`createApp` with fake dependencies, `app.init()`, then `app.inject()`. Take the list of routes from `openApiDocument(app)` and call each one without
a session: a new controller is then covered without anybody thinking of it. The marketplace repository has the whole file:
`fixtures/nest/test/app.test.ts`.
