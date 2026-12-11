# Anthropic's own plugins that /core:plugins may offer

Reviewed on 2026-12-11 against the `claude-plugins-official` catalog ([ADR-0024](../../../../../docs/adr/0024-platform-alignment-2.md)).
Only plugins that Anthropic itself publishes in that catalog (source under `./plugins/` of
`anthropics/claude-plugins-official`) are offered here, and only ones that do not repeat a plugin of this marketplace.
Vendor plugins listed in the same catalog (for example Expo, Figma, Context7) are third-party content: they follow the
admission policy (review, vendor, eval, ADR) and are never offered from this list.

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
| `mcp-server-dev` | The project builds an MCP server (`@modelcontextprotocol/sdk` or `mcp` in its dependencies). | Nothing here covers MCP server design. |
| `agent-sdk-dev` | The project uses the Claude Agent SDK (`@anthropic-ai/claude-agent-sdk` or `claude-agent-sdk`). | Nothing here covers the Agent SDK. |

Not offered, and why (do not add them without a new ADR):

| Plugin | Reason |
| --- | --- |
| `code-review`, `pr-review-toolkit`, `code-simplifier` | Claude Code has `/code-review` and `/simplify` built in; core's pre-pr runs them. The CI review uses `code-review` already (`/work-github:setup --review`). |
| `security-guidance`, `claude-security` | core's guards and pre-pr (built-in `/security-review` plus `security-auditor`) cover this; a second reviewer on every Stop doubles cost and noise. |
| `feature-dev`, `ralph-loop` | Their planning and autonomous loops compete with core's plan, implement, verify and pre-pr steps and its approval rules. |
| `commit-commands` | work-github's `pr` skill does this with the project's conventions. |
| `frontend-design` | The `design` plugin covers design direction and UI work. |
| `hookify` | Project hooks it writes run with the user's full access and skip this marketplace's tests; add rules with core's `guardrail` instead. |
| `claude-md-management` | core:init scaffolds `CLAUDE.md` and core's `guardrail` records lessons; two writers would drift. |
| `typescript-lsp`, `jdtls-lsp`, `csharp-lsp` | stack-web, stack-node, stack-java-spring and stack-dotnet ship their own language servers. |
| `plugin-dev` | For writing marketplaces like this one, not for projects. |
| Output styles, reports and demos (`explanatory-output-style`, `learning-output-style`, `session-report`, `receipts`, `playground`, `theme-examples`, and similar) | Personal preferences, not project configuration. |
