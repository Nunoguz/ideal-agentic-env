# Getting started

Three steps from zero to a project with rules, guardrails, CI and a green first check.

## Before you start

You need Claude Code 2.1.332 or newer (`claude --version`; `claude update` upgrades it), Node.js 20 or newer and git. Your project's own toolchain (JDK, .NET SDK, Node…) is needed for its checks, and Docker for integration tests that use Testcontainers.

## 1. Add the marketplace and install core (once per machine)

```bash
claude plugin marketplace add Nunoguz/ideal-agentic-env
```

```bash
claude plugin install core@ideal-agentic-env
```

core is installed for your user, so `/core:init` is there in every project. Until you run it in a project, core stays out of the way: its hooks do nothing there and it adds a single hint line to the session.

## 2. Run `/core:init` in your project

Open the project folder in Claude Code and run `/core:init`. It:

1. detects your stack and shows a checklist of plugins. Detected ones are marked; tick or untick what you want,
2. installs the chosen plugins for this project, together with `governance` and `work-github`, which every project gets,
3. writes the project skeleton: `CLAUDE.md`, `REVIEW.md`, `scripts/verify.mjs`, CI workflows, the PR template and the pre-push hook. It never overwrites a file you have,
4. runs every plugin's setup: path-scoped rules, verify steps, CI steps and Dependabot,
5. runs `node scripts/verify.mjs --fast` and shows you the result.

Starting from an empty folder? There is nothing to check yet. Create the service with a scaffold, for example `/stack-java-spring:scaffold`, `/stack-dotnet:scaffold`, `/stack-web:scaffold` or `/stack-node:scaffold`, then run `/core:init` again.

## 3. Restart Claude Code

The new plugins' skills and hooks load on restart. Then commit the setup on a branch and open a pull request.

## Check your account's data setting

On a personal plan (Free, Pro, Max) one setting decides whether your sessions, Claude Code included, may be used to
train models. With it on, data is kept for five years; with it off, 30 days. Before you work on customer or company
code, open [claude.ai/settings/data-privacy-controls](https://claude.ai/settings/data-privacy-controls) and turn it off
unless your company says otherwise. Everybody does this for their own account; no plugin can check it. `/feedback` and
`/share` keep the transcript they send for five years, whatever the setting. Source:
[data usage](https://code.claude.com/docs/en/data-usage), read on 2026-12-24.

## Joining a project that is already set up

You do not run `/core:init` again, but you do install the plugins once per machine. Since version 2.1.349 Claude Code no longer loads a project's plugins until they are installed, and it says so only in the Errors tab of `/plugin`. **Without core none of the safety hooks run.** This also applies to a clone that worked before you updated Claude Code.

1. In a terminal, add the marketplace and install core:

   ```bash
   claude plugin install core --marketplace Nunoguz/ideal-agentic-env
   ```

2. Open the project in Claude Code, trust the folder and run `/core:update`. It installs the project's other plugins and may refresh managed files.
3. Restart Claude Code.
4. Check [your account's data setting](#check-your-accounts-data-setting).

If a plugin is still missing, core says so at the start of the session.

## Changing plugins later

Run `/core:plugins`. It shows the same checklist with your current plugins marked. Ticking a plugin installs and sets it up. Unticking one removes it together with the rules, CI blocks and verify steps it added. `core`, `governance` and `work-github` always stay.

In a Unity, Unreal or native Xcode project it also offers the maker's own plugin, unticked, and first says what that plugin may do.

## Updating

Run `/core:update` in the project, then restart Claude Code. It:

1. updates every plugin the project uses, and installs any your clone lacks,
2. refreshes the rules, CI blocks and scripts their setups manage. Files you edited are kept and listed, and you decide about each one,
3. runs `verify --fast` and tells you what changed.

When it changed files, one person commits them in a pull request; everyone else gets them with `git pull`.

Stable plugins never break a project in a minor or patch update. A breaking change comes only in a major version, with a migration note that `/core:update` shows you.

## For product owners

- **From an idea to issues:** ask Claude to "write a spec for offline mode" (or "bu özellik için PRD yaz"). The
  `spec` skill writes `docs/specs/<slug>.md` with the problem, the users, the outcome and how it is measured, and the
  open questions, then breaks it into issues after you agree.
- **What to measure:** "what events should we track" runs governance's `tracking-plan` skill. It writes
  `docs/analytics/tracking-plan.md` and keeps personal data out of analytics by default.
- **Reports without asking:** `/work-github:setup --routines` writes prompts for a weekly backlog digest, a release
  notes draft and a monthly stale sweep. Create each with `/schedule` (or a desktop scheduled task); a routine only
  reads and opens or updates one issue. See the [work-github README](../plugins/work-github/README.md).

## Being found

A website that works can still be invisible. The `growth` plugin makes search part of the build: tick it
in `/core:plugins`, then run `/growth:setup`. It installs `seo-check`, which fails CI on a production `noindex`, a
`robots.txt` that blocks everything, missing titles, descriptions or canonicals, broken `hreflang`, invalid JSON-LD,
orphan and near-duplicate pages. Setup asks once whether AI vendors may train on the site; search crawlers stay allowed
either way.

For a mobile app (experimental) it installs `store-lint`, which checks the store listings kept in the repository against the store
limits, and `deeplink-check` for Universal Links and App Links; pushing listings to the stores asks first.

Then ask Claude "SEO kontrolü yap", "mağaza açıklamasını yaz", "plan the launch", "which
keywords should we target", "write a guide page for this search" or "we are moving to a new domain". It works from your own Search Console exports
(you download them; no credentials) and never estimates search volume or promises rankings. Keep one export a month
and ask "how are our keywords doing": it compares each target query's average position with the month before. The
optional Search Console API fetch replaces the download and lifts the export's 1,000-row limit (growth README). See the
[growth README](../plugins/growth/README.md).

## Features that call a language model

A summary, a classification or an assistant inside your product: tick `ai-features` (experimental) in `/core:plugins`, then run
`/ai-features:setup`. It adds a rule that loads with AI code, the register `ai-features.json` (models, limits, budgets, tools) and
`ai-check`, which fails CI on a call without limits, a tool that acts without the user's approval, or a provider key in a browser
or in an automatic CI job. Then ask Claude for the feature ("summarise the
customer's messages") and for its tests ("did my new prompt get worse?"). `ai-eval` replays recorded answers in CI. It works with any
provider, and nothing billed runs without your yes. See the
[ai-features README](../plugins/ai-features/README.md).

## Security of an app that outsiders use

Tick `appsec` (experimental) in `/core:plugins`, then run `/appsec:setup` and name the pages it should look at. `verify --full`
then starts the built app and fails on a missing content security policy, a page that any site can frame, or a session cookie
without its flags. Ask Claude "fix our security headers" or "add a SECURITY.md": it asks you for the address and the times you can
keep. "Check us against OWASP ASVS" starts a record in which every "met" names its proof, "test whether users can reach each other's
data" writes abuse tests, and "check our APK" reads the built mobile app. See the [appsec README](../plugins/appsec/README.md).

## A 2D, isometric or 3D game in the browser, and as an app

Tick `game` (experimental) and `stack-web` in `/core:plugins`, then run `/game:setup`. Start with `/game:game-design`: one page with what the
player does, the controls, and what is left out. Then ask Claude for the smallest version ("build the first level with rectangles"), and
later for mechanics ("add a beetle that walks along its platform"). `verify --full` plays the built game and fails when it runs faster on a
120 Hz screen, a key stays held, or a recording ends differently. "Players say it keeps running by itself" starts the search for a bug. See the
[game README](../plugins/game/README.md). "Put the game into a mobile app" shows the same game in an Expo app. Turn-based games need `stack-mobile` instead.

## Limits for new code, and going live

**`/core:quality`** makes `verify --full` fail when a branch adds code without tests, copies a block that exists, or makes a function
too complex. You choose which of the three. Old code never turns red. Coverage needs the test step to write a report; the skill has the
commands for Node, .NET and Java.

**`/core:go-live`**, before a first launch or a large release, goes through a restore test, rollback, alerts, load, rate limits, secrets,
security, privacy and the stores with you and keeps the result in `docs/go-live.md`. A line is proven only with evidence and a recent date.

## Optional extras

**Claude reviews every pull request.** Run `/work-github:setup --review`, add the `CLAUDE_CODE_OAUTH_TOKEN` secret (from `claude setup-token`) or `ANTHROPIC_API_KEY`, and install the Claude GitHub App (`/install-github-app`). Each review is billed to that account. See the [work-github README](../plugins/work-github/README.md).

**Tell auto mode what you trust.** Fill in the "Trusted environment" section of the project's `CLAUDE.md`: your source organization, registries, cloud accounts and clusters, and which of them are production. Auto mode's safety classifier reads it.

**`bypassPermissions` does not switch the guards off.** In that mode core's hooks still decide: a command they deny stays denied, one that needs typed confirmation still waits for the phrase, and one they ask about still asks (checked live on Claude Code 2.1.334 with `npm run live-checks`). Everything else runs without asking, so use the mode only in a disposable environment.

**OS sandbox for shell commands.** Claude Code's own `/sandbox` command turns it on for you (macOS, Linux and WSL2; Linux needs `bubblewrap` and `socat`). It writes your local settings, not the shared ones. The first time a command needs a new network host, Claude Code asks. The hosts each stack needs:

| Stack | Hosts |
| --- | --- |
| npm (stack-web, stack-node, stack-mobile) | `registry.npmjs.org` |
| .NET (stack-dotnet) | `api.nuget.org`, `*.nuget.org` |
| Java (stack-java-spring) | `repo.maven.apache.org`, `repo1.maven.org`, `plugins.gradle.org`, `services.gradle.org` |
| git over HTTPS | `github.com` |

Docker does not work inside the sandbox, so Testcontainers tests and `docker compose` fail there. Run `verify --full` yourself, or add a narrow entry such as `"docker compose *"` to `sandbox.excludedCommands` in your local settings. An excluded command runs with your full access.

Inside the sandbox a command still asks for permission as usual (Claude Code 2.1.325); `"autoAllowBashIfSandboxed": true` under `sandbox` in your local settings runs sandboxed commands without asking, except in auto mode, which checks them like any other command (2.1.345). Sandboxed commands also cannot read saved SSH keys and cloud CLI logins (2.1.341), so `git push` over SSH or a cloud CLI fails there with an authentication error. Push from your own terminal, or allow only the one path the tool needs in `sandbox.filesystem.allowRead` in your local settings.

## Common problems

| Symptom | Fix |
| --- | --- |
| `/core:init` is not found | Install core (step 1), then restart Claude Code. |
| "Plugin … is enabled in project settings but isn't installed" | Run the `claude plugin install … --scope project` command in the message, then restart. |
| `verify --fast` says "NO CHECKS CONFIGURED" | The project has no code or no stack plugin yet. Add code or a scaffold and run `/core:init` again. |
| Claude asks before writing `CLAUDE.md`, `.claude/`, `.github/` or a migration | These are protected paths. Read the change and approve it. |
| A setup command does not run when you describe it | Commands that change the project (`init`, `plugins`, `setup`, `scaffold`, `upgrade-deps`) run only when you type them. |
| Java: "jdtls not found" | Optional code intelligence: `brew install jdtls` on macOS. Everything else works without it. |
| Java: Testcontainers cannot find Docker | Start Docker. CI uses the runner's Docker. |
| `security` fails on a license or a vulnerability | Upgrade the dependency. If you cannot, the project owner may accept an exception in `osv-scanner.toml`, with a reason and an expiry date, in a reviewed pull request. Spring Boot projects meet this for Logback and Jakarta Annotations; see the [stack-java-spring README](../plugins/stack-java-spring/README.md). |
| A new dependency version is refused | There is a 14-day cooldown on new releases. `/<stack>:upgrade-deps` lists the versions you can take. |
| `npm install` stops with `ETARGET … with a date before` or `ESTRICTALLOWSCRIPTS` | Install protection is on: the version is younger than 14 days, or nobody reviewed its install script. Take an older version, or read the script and run `npm approve-scripts <package>`. |
| A plugin was updated but the project has old rules | Run `/<plugin>:setup --refresh`. |

## Feedback checklist

Trying this for the first time? Fill this in and send it to the maintainer.

- [ ] Time from step 1 to the first green `verify --fast`: ____ minutes
- [ ] Prerequisites I had to install: ____
- [ ] `/core:init` detected the right stack: ____
- [ ] The plugin checklist was clear, and nothing changed that I did not expect
- [ ] The first pull request's CI was green. If not, what failed: ____
- [ ] A guardrail surprised me (which one): ____
- [ ] Missing or wrong on this page: ____
