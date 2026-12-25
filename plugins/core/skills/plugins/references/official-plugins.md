# Official plugins that /core:plugins may offer

## Anthropic's own

Reviewed on 2026-12-11 against the `claude-plugins-official` catalog: 316 plugins, 41 of them Anthropic's own, every one
of which is in one of the two tables below ([ADR-0024](../../../../../docs/adr/0024-platform-alignment-2.md)).
Only plugins that Anthropic itself publishes in that catalog (source under `./plugins/` of
`anthropics/claude-plugins-official`) are offered here, and only ones that do not repeat a plugin of this marketplace.
Vendor plugins listed in the same catalog (for example Expo, Figma, Context7) are third-party content: they follow the
admission policy (review, vendor, eval, ADR) and are never offered from this list. The one exception is the short list
under "From a platform's own maker" below.

Offer a plugin only when its "offer when" matches the project. Never pre-tick one. Install only what the user ticks:
`claude plugin install <name>@claude-plugins-official --scope project`.

| Plugin | Offer when | Why it does not overlap |
| --- | --- | --- |
| `skill-creator` | The team wants a skill of its own in `.claude/skills/` (a project workflow no plugin here covers). | This marketplace ships plugin skills; it does not help write project skills. |
| `pyright-lsp` | Python files (`pyproject.toml`, `requirements*.txt`, `*.py`). | No Python stack plugin here (frozen until a project asks). |
| `gopls-lsp` | `go.mod`. | No Go stack plugin. |
| `rust-analyzer-lsp` | `Cargo.toml`. | No Rust stack plugin. |
| `kotlin-lsp` | `*.kt` or `*.kts` sources outside Gradle build scripts, for example an Android app. | stack-java-spring's language server is jdtls (Java). |
| `swift-lsp` | `Package.swift` or `*.xcodeproj`. | No native iOS profile (frozen until a project asks). |
| `clangd-lsp` | `CMakeLists.txt` or `compile_commands.json`. | No C or C++ stack plugin. |
| `php-lsp` | `composer.json`. | No PHP stack plugin. |
| `ruby-lsp` | `Gemfile`. | No Ruby stack plugin. |
| `lua-lsp` | `*.lua` sources or `.luarc.json`. | No Lua stack plugin. |
| `mcp-server-dev` | The project builds an MCP server (`@modelcontextprotocol/sdk` or `mcp` in its dependencies). | Nothing here covers MCP server design. |
| `agent-sdk-dev` | The project uses the Claude Agent SDK (`@anthropic-ai/claude-agent-sdk` or `claude-agent-sdk`). | Nothing here covers the Agent SDK. |
| `code-modernization` | The user wants to move legacy code to another language or architecture, or the project is on a platform no stack plugin here upgrades (for example .NET Framework 4.x with `packages.config`). Say that its steps start many agents, so a pilot module comes first. | A stack's `upgrade-deps` moves a supported stack one major version at a time. This plans a bigger move and proves it: old and new code run on the same inputs. It writes only `analysis/` and `modernized/`, never the legacy source, and core's guards still apply. |
| `claude-security` | The project handles health, payment or identity data, or faces the internet and is about to be released. Say first: it needs Python 3.9 as `python3`, a scan uses a lot of the plan's usage and grows with the repository, and `low` effort or one folder is the way to start. | pre-pr reviews a diff. This scans the whole codebase with several agents, only when the user starts it, and its agents check each finding. It writes one `CLAUDE-SECURITY-<timestamp>/` folder; patches are never applied on their own. |

Not offered, and why (do not add them without a new ADR):

| Plugin | Reason |
| --- | --- |
| `code-review`, `pr-review-toolkit`, `code-simplifier` | Claude Code has `/code-review` and `/simplify` built in; core's pre-pr runs `/code-review`. The CI review uses `code-review` already (`/work-github:setup --review`). |
| `security-guidance` | core's guards and pre-pr (built-in `/security-review` plus `security-auditor`) cover this; a second reviewer on every Stop doubles cost and noise. |
| `feature-dev`, `ralph-loop` | Their planning and autonomous loops compete with core's plan, implement, verify and pre-pr steps and its approval rules. |
| `commit-commands` | work-github's `pr` skill does this with the project's conventions. |
| `frontend-design` | The `design` plugin covers design direction and UI work. |
| `hookify` | Project hooks it writes run with the user's full access and skip this marketplace's tests; add rules with core's `guardrail` instead. |
| `claude-md-management` | core:init scaffolds `CLAUDE.md` and core's `guardrail` records lessons; two writers would drift. |
| `typescript-lsp`, `jdtls-lsp`, `csharp-lsp` | stack-web, stack-node, stack-java-spring and stack-dotnet ship their own language servers. |
| `plugin-dev` | For writing marketplaces like this one, not for projects. |
| `claude-code-setup` | It recommends hooks, skills, MCP servers and subagents for a codebase. `/core:init` and `/core:plugins` set those up from reviewed, tested content; a second recommender would suggest unreviewed ones. |
| `mcp-tunnels` | It connects Claude to a private MCP server through Anthropic's tunnel: an organization's infrastructure decision, not a project default. MCP servers follow the admission policy. |
| `math-olympiad`, `math-proof`, `cwc-makers` | Not about software projects: competition mathematics, proofs, and a hardware kit's onboarding. |
| Output styles, reports and demos (`explanatory-output-style`, `learning-output-style`, `session-report`, `receipts`, `playground`, `theme-examples`, `project-artifact`, `champion-kit`) | Personal preferences, team programs and reports, not project configuration. |

## From a platform's own maker

[ADR-0035](../../../../../docs/adr/0035-plugins-from-a-platforms-maker.md) allows these because no plugin here covers the platform,
the maker of the platform publishes them, and we read the version named below. `--detect --json` reports the ones that fit in
`makerPlugins`. Never pre-tick one. They were read, not run here.

| Plugin | Offer when | Version we read | Say first |
| --- | --- | --- | --- |
| `unity` (Unity Technologies) | `ProjectSettings/ProjectVersion.txt` | 0.1.9-beta, `81b6079e465246dbca42987469e80b71c2cca9d2`, 2026-12-24 | A beta with 33 skills, about 2,300 tokens in every session. Four of them (`unity-cli`, `new-unity-project`, `unity-package-management`, `craft-game-floors`) let Claude run shell commands without asking while they are in use. It works through the `unity` CLI, which the user installs from Unity's site: core blocks the plugin's `curl ... \| bash` line. The CLI sends an anonymous usage ping on each run unless `DO_NOT_TRACK=1` is set. New projects are linked to Unity's cloud unless `--no-cloud` is given. Unity Companion License. |
| `unreal-engine-skills-for-claude-code` (Epic Games) | `*.uproject` | 3.1.2, `0e27bde2b55c5d3f6948532f4296aaa3654d8f4b`, 2026-12-24 | Three skills, about 800 tokens in every session, and a short note at session start. It drives the open Unreal Editor through an MCP server that the user switches on in the editor. That server can run any Python in the editor and delete assets, and any program of the same user can reach its port. Never use it with permission prompts switched off. MIT. |
| `xcode` (Apple) | An `*.xcodeproj` or `*.xcworkspace` that is not React Native's, Expo's, Flutter's or a game engine's | Xcode 27.1, build `27A9275`, 2026-12-25 | Works on a Mac with Xcode only. 15 skills (SwiftUI, App Intents, accessibility, translation, build security settings, running the app on a simulator or device), about 3,000 tokens in every session, and one MCP server, `xcrun mcpbridge`. The content comes from the installed Xcode and changes with it. Install it while Xcode is open: with Xcode closed the plugin comes without skills. The user has to allow external agents in Xcode's Intelligence settings; that is their decision, never change it for them. Translation and device checks start several agents. |

For all three: **core's guards do not see what happens inside the editor.** Deleting assets through the Unity CLI's C# commands or an Unreal
tool is not stopped or asked about by core. Files that a call names are checked, so Xcode's own file tools cannot read `.env` (ADR-0036).
Tell the user to commit before a long session, to keep permission prompts on, and to review the diff after it.

What `catalog` means: `reviewed`, this machine would install the version we read. `changed`, the catalog (or the installed Xcode) has moved
on, so the user would get a version nobody here has read; say that. `unknown`, there is nothing on this machine to compare with; say that too.
Plugins can update themselves later, so our review covers the named version only.

Not offered:

| Plugin | Reason |
| --- | --- |
| Every other vendor plugin | It is not made by the maker of the platform, or a plugin here covers the topic. |
