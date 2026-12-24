# stack-java-spring

> **Status:** Stable, 1.x. Proven with Maven: `verify --full` is green in the `fixtures/spring-postgres` fixture CI.
> Gradle support is **experimental**: detection and verify steps are unit tested but were not tried in a real project.

The stack plugin for Java / Spring Boot backends: Java language and build discipline, Spring Boot, Spring Modulith
boundaries and tests. Flyway migrations and SQL rules are in `data-sql`.

## What it does

- **Rules (path-scoped):** `/stack-java-spring:setup` writes rules for the modules it detects under
  `.claude/rules/stack-java-spring/`.
  - `java.md` (every Java and build file): wrapper and BOM discipline, `Optional` and `record`, `Clock`, `BigDecimal`,
    structured logging, locale-sensitive string operations (under `tr-TR`, `"FILE".toLowerCase()` is `"fıle"`).
  - `spring-boot.md` (Spring Boot modules): constructor injection, validated `@ConfigurationProperties`, DTO records,
    ProblemDetails, `@Transactional` traps, `ddl-auto=validate`, Spring Security denying everything by default,
    Actuator.
  - `modulith.md` (when Spring Modulith is used): module API and internal packages, `ApplicationModules.verify()`,
    communication through events, each module owning its tables.
  - `testing.md` (test sources): Testcontainers with `@ServiceConnection`, no H2, slice tests, ArchUnit, a fixed
    `Clock`.
- **API contract:** `.github/scripts/contract-check.mjs` runs in `verify --full`. It compares the committed OpenAPI
  document (JSON, 3.x; `openapi.json`, or the globs in `apiContract.documents`) with the base branch and fails on a
  change that breaks existing clients. New answers a client may not know (an enum value) are notes. It needs no other
  tool. With `apiContract.generate` it also checks that the committed copy is up to date; an intended break is accepted
  by id, with a reason, in `apiContract.accept`.
- **Verify:** runs with the wrapper at the root (`mvnw.cmd` on Windows). With Maven, `test-compile` in `fast`, plus
  `spotless:check` when the pom has Spotless; `verify` in `full`. With Gradle, `testClasses`, `spotlessCheck` and
  `check`. `core:init` uses the same names, so steps are not added twice.
- **Formatter:** not run per edit, because starting a JVM for each file is too slow. Formatting is checked by Spotless
  in verify. Without Spotless, setup says so in a note.
- **CI:** a `setup-java` step in `ci.yml`: Temurin, the Java version the build asks for (`java.version`,
  `maven.compiler.release`, a Gradle toolchain or `.java-version`), and the Maven or Gradle cache. Testcontainers uses
  the runner's Docker.
- **Dependabot:** the `maven` or `gradle` ecosystem, 14-day cooldown.
- **LSP:** `jdtls`. The plugin does not install the binary; setup prints the install command when it is missing. Not
  yet tried in a real Claude session.

## The license gate (governance)

governance's dependency gate scans the resolved tree of a Maven project (compile and runtime, not test). In almost
every Spring Boot project two dependencies fall outside the default allowlist and turn the gate red:

- Logback (`logback-classic`, `logback-core`): EPL-2.0 or LGPL-2.1,
- `jakarta.annotation-api`: EPL-2.0 or GPL-2.0 with the Classpath Exception.

They were not added to the default allowlist (the repository owner's decision, 2026-11-24). Accepting them is **that
project owner's** decision. If accepted, an entry with a reason and an expiry date goes into `osv-scanner.toml`, in a
reviewed PR; vulnerability scanning continues. Example:
[`fixtures/spring-postgres/osv-scanner.toml`](../../fixtures/spring-postgres/osv-scanner.toml).

## Skills

| Skill | How it is called | What it does |
| --- | --- | --- |
| `setup` | `/stack-java-spring:setup` | Applies the contract to the project, add-only. |
| `scaffold` | `/stack-java-spring:scaffold` | Creates a new Spring Boot service with Spring Modulith, Flyway and Testcontainers. |
| `upgrade-deps` | `/stack-java-spring:upgrade-deps` | Upgrades BOMs first, then the rest, with a 14-day cooldown (`maven-cooldown.mjs`, Maven Central release dates). |
| `test` | Automatically | JUnit 5, slice and Testcontainers integration tests, Modulith and ArchUnit. |
| `api-endpoint` | Automatically | Adds an endpoint with its records, validation, owner check, ProblemDetails, paging, OpenAPI document and tests. |
| `new-module` | Automatically | Adds a new Spring Modulith module with its API, migration, events and tests. |
| `service-feature` | Automatically | Builds sign-in and accounts (sessions, tokens, OAuth, reset, passkeys), webhooks, idempotency, file uploads, background jobs with an outbox, cache, transactional e-mail and live updates, with reviewed code and tests for attacks and failures. |
| `load-test` | Automatically | Measures how much traffic the service carries, with k6: a scenario, thresholds, and a runner that refuses every target except this machine and listed staging hosts. |

## Installation

Run `/core:init` and `/governance:setup` first; `/data-sql:setup` too when there is a database.

```bash
claude plugin install stack-java-spring@ideal-agentic-env --scope project
```

Then run `/stack-java-spring:setup` in the project.

## What it does not cover

- **Message brokers** (Kafka, RabbitMQ) and code for a WebSocket service; the live updates use server-sent events.
- **Kotlin, Quarkus and Micronaut,** and API contracts that are not OpenAPI 3.x JSON (gRPC, GraphQL).
- **Migrations and queries** are in `data-sql`.
