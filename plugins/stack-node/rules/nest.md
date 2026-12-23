# NestJS rules (stack-node)

- Validate every parameter. NestJS 12: `@Body({ schema })` with a zod schema and a global `StandardSchemaValidationPipe`; the `schema` alone checks nothing, and a parameter without one is not checked. With class DTOs: a global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`.
- Never `import type` an injected class: it compiles, and the dependency is missing at startup. An interface cannot be injected.
- A module exports only its public services. Other modules import the module, never its providers or repositories. `forwardRef` between modules is a design problem to fix, not a tool.
- AuthN and authZ in guards, deny by default (a guard registered with `APP_GUARD`, with an explicit `@Public()` opt-out). Authorization checks ownership of the resource.
- Exception filters map domain errors to responses and never leak internal messages.
- Configuration is parsed with a schema at startup, in one place (`loadConfig`, or `@nestjs/config` with `validationSchema`).
- Tests: `Test.createTestingModule` with overrides for external dependencies; e2e tests with `supertest` against the app instance.
- Call `app.enableShutdownHooks()` and close connections on shutdown.
- Never use `synchronize: true` (TypeORM) outside tests. Schema changes go through migrations.
