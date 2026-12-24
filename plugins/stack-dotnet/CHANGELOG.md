# Changelog — stack-dotnet

## 1.8.1

- **`api-endpoint` checks the record, not only the role:** the caller's tenant or user goes into the query, with a test for somebody else's record. Found by reading the results of the first run of the output evals.

## 1.8.0

- **New skill `load-test`** (coverage plan S7): a k6 scenario with thresholds and a runner that accepts only this machine, or a staging host that
  the project has listed and the user has confirmed for this run. This repository's CI runs it with a real k6.
- After `/stack-dotnet:setup --refresh`, a direct `k6 run` asks first (core's shell-guard).

## 1.7.0

- **`service-feature` covers background jobs with an outbox, cache, transactional e-mail and live updates** (coverage plan S4). Each topic has a
  shared reference with decisions, rules and a test list, and one with this stack's code. `fixtures/dotnet-sqlserver` tests it on SQL Server.

## 1.6.0

- **Module boundary test** (coverage plan S6): `module-boundaries.md` in the `scaffold` skill has a test that reads the compiled code and fails when
  a feature uses another feature's `Internal` types or features depend on each other in a circle. No package needed. CI proves it on a
  module that breaks the rule in six ways: base class, attribute, generic field, method body, async lambda and generic call.
- `aspnetcore.md` names the convention. Run `/stack-dotnet:setup --refresh` to get it.

## 1.5.0

- **`service-feature`: file uploads.** A size limit while streaming, the type by content, random names, access checks and safe headers at download, metadata removal, scanning and presigned uploads. The code that stores a file and writes the download headers is tested; image processing, scanning and object storage are text only.

## 1.4.0

- **`service-feature`: webhooks and repeated requests.** Signatures over the raw body with a time limit and two secrets, one effect per event id or `Idempotency-Key` in one transaction, an outbox for effects outside the database, and sending to customer addresses without reaching the internal network. The `dotnet-sqlserver` fixture compiles and tests the code, with eight parallel requests against SQL Server.

## 1.3.0

- **New skill `service-feature`,** first topic sign-in: sessions, cookies, cross-site requests, passwords, one-time links, OAuth and OpenID Connect, refresh token rotation, passkeys and second factors. It has a decision table, code for this stack and a list of attack tests the project keeps. The session code is compiled and tested in the `dotnet-sqlserver` fixture, including the case where the cookie handler would keep a planted session key at sign-in. The OpenID Connect part is not tested.

## 1.2.0

- **API contract check.** For ASP.NET Core projects, setup installs `.github/scripts/contract-check.mjs` and the `api contract` step of `verify --full`. It compares the committed OpenAPI document with the base branch and fails on a change that breaks existing clients. Without a document it says `NOTHING CHECKED` and passes.
- The scaffold reference has a test that writes `openapi.json` from the running API. In CI the step fails when that differs from the committed file. The `dotnet-sqlserver` fixture runs both.
- After the update, run `/stack-dotnet:setup` once: it adds the script and the step.

## 1.1.0

- Setup says when the project declares a .NET version that no longer gets free security fixes, or stops getting them within 90 days (dates in `shared/support.mjs`, no network call). The note changes nothing and never fails CI.

## 1.0.6

- The shared setup library (`stack-lib.mjs`) was updated (wrap-up W3):
  - A condition can test a dependency's declared major version: `dependencyMajor: { "<name>": "N" | ">=N" | "<N" }`.
    The major is read from the spec in `package.json` (`^7.0.0`, `~7.1`); a spec without one (`latest`, `*`,
    `workspace:*`) never matches.
  - A hint's note can name `{{COOLDOWN_DATE}}`, the last publish date the 14-day release cooldown allows
    (YYYY-MM-DD, UTC), for `npm install --before`. Setup makes no network call for it.
  This plugin's setup output does not change.

## 1.0.5

- The shared setup library (`stack-lib.mjs`) was updated (creative C7 fixes):
  - A CI step that uploads an artifact is now told apart by its artifact name. Before, a second plugin's
    `actions/upload-artifact` step (creative's `experience-verify` evidence) was skipped as a duplicate of the first
    (design's `ui-verify`), although the dry run said it would be written. The same action with the same artifact
    name, or none, is still skipped.
  - A settings object that the contract and several profiles each add part of is merged at every depth, the first value
    winning, so no part is lost. An existing value in the project is still never changed.
  This plugin's setup output does not change.

## 1.0.4

- The shared setup library (`stack-lib.mjs`) was updated: plugin-owned settings objects in
  `.claude/ideal-agentic-env.json` are now merged add-only at every depth, so setup and `--refresh` add a missing
  nested setting. An existing value is never changed, but a nested key that was deliberately deleted comes back on the
  next setup or refresh; set it to a value instead of deleting it. This plugin's own settings have no nested defaults,
  so its setup output does not change today.

## 1.0.3

- Requires Claude Code 2.1.332 or newer (`engines`). Update Claude Code (`claude update`), then run `/core:update` in your projects. On an older Claude Code this plugin stays at its current version and gets no further updates ([ADR-0021](../../docs/adr/0021-claude-code-floor-2-1-332.md)).

## 1.0.2

- Needs Claude Code 2.1.323 or newer (`engines` in `plugin.json`). Older versions ignore the field and still load the plugin.
- Depends on `core` (`dependencies`): installing this plugin also installs core, and Claude Code refuses to disable core while this plugin is enabled ([ADR-0014](../../docs/adr/0014-engines-and-dependencies.md)). No behavior change.

## 1.0.1

- CI fragment: `actions/setup-dotnet` v6.1.0 (was v4.3.1), Node.js 24 (self-hosted runners need v2.327.1 or newer). The inputs used (`dotnet-version`, `global-json-file`, `cache`, `cache-dependency-path`) are unchanged. Run `/stack-dotnet:setup --refresh` to update a project's `ci.yml` block.

## 1.0.0

- Stable: no breaking changes within 1.x; every breaking change comes with a major version and a migration note ([ADR-0012](../../docs/adr/0012-v1-versioning-promise.md)). On top of 0.1.0 it brings only the items in this section.
- The shared setup library (`stack-lib.mjs`) was updated: Maven/Gradle manifests, a `dependencyPrefixes` condition, verify commands per platform, conditional Dependabot entries. The LSP check no longer runs the binary; it looks it up on PATH. This plugin's behaviour did not change.

## 0.1.0

- `dotnet.md`: a same-line security patch that fixes a red finding does not wait for the cooldown (ADR-0009 addendum).
- First release, built on stack contract v2 ([ADR-0010](../../docs/adr/0010-stack-contract-v2.md)): `.csproj` manifests, `Microsoft.NET.Sdk.Web` detection and the `{solution}` placeholder.
- Rules: `dotnet.md`, `aspnetcore.md`, `testing.md`.
- `setup`: the formatter (CSharpier or `dotnet format whitespace`), build/format/test verify steps, a `Directory.Build.props` template, a `setup-dotnet` step in `ci.yml`, the `nuget` Dependabot entry, the `csharp-ls` check.
- Skills: `scaffold`, `test`, `api-endpoint`, `upgrade-deps` (a 14-day cooldown using the NuGet registration API).
- The `Directory.Build.props` template switches off CA1707 in `*.Tests` projects: `testing.md` has test names written like sentences (`Returns_404_when_...`).
- `aspnetcore.md` and the scaffold reference: in an app that uses `MapIdentityApi`, a fallback policy also locks `/login`; `RequireAuthorization` per group is recommended (found in the sample repository).
- Hint: setup says so when EF Core migrations are not marked as generated code in `.editorconfig`.

## 0.0.1

- Skeleton created (phase 0).
