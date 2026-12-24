# Changelog — stack-java-spring

## 1.8.1

- **The cache reference evicted too late.** Spring Data Redis 4 sends `put` and `evict` in the background, so a read right after
  a change could still get the old value, and a failed write was not logged. The code now uses `immediateWrites()`. A project that copied the
  reference should add it. Found by a test that failed now and then in this repository's CI.

## 1.8.0

- **New skill `load-test`** (coverage plan S7): a k6 scenario with thresholds and a runner that accepts only this machine, or a staging host that
  the project has listed and the user has confirmed for this run. This repository's CI runs it with a real k6.
- After `/stack-java-spring:setup --refresh`, a direct `k6 run` asks first (core's shell-guard).

## 1.7.0

- **`service-feature` covers background jobs with an outbox, cache, transactional e-mail and live updates** (coverage plan S4). Each topic has a
  shared reference with decisions, rules and a test list, and one with this stack's code. `fixtures/spring-postgres` tests it on PostgreSQL and Redis.

## 1.6.0

- **New skill `api-endpoint`** (coverage plan S6), as in the other two backend stacks. Its reference is a complete feature: a controller, a
  service, a repository whose every query names the owner, field errors, paging and a conflict. `fixtures/spring-postgres` compiles and tests it.
- **The OpenAPI document of springdoc is proven:** a test writes `openapi.json`, and the contract check reads it. Found on the way and in the
  reference now: springdoc numbers equal method names (`get_1`), says 200 for `ResponseEntity.created`, and an exception of another module
  needs an advice, not a handler in one controller.

## 1.5.0

- **`service-feature`: file uploads.** A size limit while streaming, the type by content, random names, access checks and safe headers at download, metadata removal, scanning and presigned uploads. The code that stores a file and writes the download headers is tested; image processing, scanning and object storage are text only.

## 1.4.0

- **`service-feature`: webhooks and repeated requests.** Signatures over the raw body with a time limit and two secrets, one effect per event id or `Idempotency-Key` in one transaction, an outbox for effects outside the database, and sending to customer addresses without reaching the internal network. The `spring-postgres` fixture compiles and tests the code, with eight parallel requests against PostgreSQL. Sending to customer addresses is text only.

## 1.3.0

- **New skill `service-feature`,** first topic sign-in: sessions, cookies, cross-site requests, passwords, one-time links, OAuth and OpenID Connect, refresh token rotation, passkeys and second factors. It has a decision table, code for this stack and a list of attack tests the project keeps. The session code is compiled and tested in the `spring-postgres` fixture against PostgreSQL. The OpenID Connect part is not tested.

## 1.2.0

- **API contract check.** For Spring Boot projects, setup installs `.github/scripts/contract-check.mjs` and the `api contract` step of `verify --full`. It compares the committed OpenAPI document with the base branch and fails on a change that breaks existing clients. Without a document it says `NOTHING CHECKED` and passes. It was not run against a document springdoc wrote yet.
- After the update, run `/stack-java-spring:setup` once: it adds the script and the step.

## 1.1.0

- Setup says when the project declares a Spring Boot version that no longer gets free security fixes, or stops getting them within 90 days (dates in `shared/support.mjs`, no network call). The note changes nothing and never fails CI.

## 1.0.5

- The shared setup library (`stack-lib.mjs`) was updated (wrap-up W3):
  - A condition can test a dependency's declared major version: `dependencyMajor: { "<name>": "N" | ">=N" | "<N" }`.
    The major is read from the spec in `package.json` (`^7.0.0`, `~7.1`); a spec without one (`latest`, `*`,
    `workspace:*`) never matches.
  - A hint's note can name `{{COOLDOWN_DATE}}`, the last publish date the 14-day release cooldown allows
    (YYYY-MM-DD, UTC), for `npm install --before`. Setup makes no network call for it.
  This plugin's setup output does not change.

## 1.0.4

- The shared setup library (`stack-lib.mjs`) was updated (creative C7 fixes):
  - A CI step that uploads an artifact is now told apart by its artifact name. Before, a second plugin's
    `actions/upload-artifact` step (creative's `experience-verify` evidence) was skipped as a duplicate of the first
    (design's `ui-verify`), although the dry run said it would be written. The same action with the same artifact
    name, or none, is still skipped.
  - A settings object that the contract and several profiles each add part of is merged at every depth, the first value
    winning, so no part is lost. An existing value in the project is still never changed.
  This plugin's setup output does not change.

## 1.0.3

- The shared setup library (`stack-lib.mjs`) was updated: plugin-owned settings objects in
  `.claude/ideal-agentic-env.json` are now merged add-only at every depth, so setup and `--refresh` add a missing
  nested setting. An existing value is never changed, but a nested key that was deliberately deleted comes back on the
  next setup or refresh; set it to a value instead of deleting it. This plugin's own settings have no nested defaults,
  so its setup output does not change today.

## 1.0.2

- Requires Claude Code 2.1.332 or newer (`engines`). Update Claude Code (`claude update`), then run `/core:update` in your projects. On an older Claude Code this plugin stays at its current version and gets no further updates ([ADR-0021](../../docs/adr/0021-claude-code-floor-2-1-332.md)).
- The CI fragments (`ci/setup-java-maven.yml`, `ci/setup-java-gradle.yml`) pin `actions/setup-java` v6.3.0. Run `/stack-java-spring:setup --refresh` to update the block in your `ci.yml`.

## 1.0.1

- Needs Claude Code 2.1.323 or newer (`engines` in `plugin.json`). Older versions ignore the field and still load the plugin.
- Depends on `core` (`dependencies`): installing this plugin also installs core, and Claude Code refuses to disable core while this plugin is enabled ([ADR-0014](../../docs/adr/0014-engines-and-dependencies.md)). No behavior change.

## 1.0.0

- First release (phase 5). Stack contract v2 gained JVM manifests: `pom.xml`, `build.gradle(.kts)` and `gradle/libs.versions.toml`. Dependencies are read as `groupId:artifactId` and detected with the new `dependencyPrefixes` condition.
- Rules: `java.md`, `spring-boot.md`, `modulith.md`, `testing.md`.
- `setup`: verify steps with the wrapper (`posix`/`win32` per platform), a format check when Spotless is present, a `setup-java` step in `ci.yml` with the build's Java version, the `maven` or `gradle` Dependabot entry, the `jdtls` check.
- Skills: `scaffold`, `test`, `new-module`, `upgrade-deps` (a 14-day cooldown against Maven Central).
- README: an example of per-project exceptions for Logback and Jakarta Annotations, which stop the license gate in Spring Boot projects.
- Evidence: `fixtures/spring-postgres` (Spring Boot 4.1, Spring Modulith 2.1, Flyway, Testcontainers PostgreSQL). Gradle is experimental.

## 0.0.1

- Skeleton created (phase 0).
