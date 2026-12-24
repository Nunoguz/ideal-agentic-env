# ADR-0035: Plugins from a platform's own maker may be offered

- **Status:** Accepted (package G6 of [the expansion plan](../plans/2026-12-expansion.md))
- **Date:** 2026-12-24
- **Amends:** the admission rule in [ADR-0024](0024-platform-alignment-2.md), decision 5

## Context

ADR-0024 allows offering Anthropic's own plugins without vendoring them. Every other plugin has to be reviewed and copied into this
repository. That does not work for a game engine: Unity, Unreal and Xcode change with every release, their makers keep the instructions
current, and we have no plugin for them. The official catalog lists one plugin from each maker. We read them on 2026-12-24.

| | `unity` | `unreal-engine-skills-for-claude-code` | `xcode` |
| --- | --- | --- | --- |
| Publisher, source | Unity Technologies, a GitHub repository pinned by commit | Epic Games, a GitHub repository pinned by commit | Apple, a command that the installed Xcode answers |
| Read | 0.1.9-beta, `81b6079`: the manifest, every skill's frontmatter and security notes, the install and safety parts of `unity-cli`, and a search of all skill files for downloads, scripts, telemetry, hidden characters and instructions to hide things from the user. Not every skill body or reference page | 3.1.2, `0e27bde`: the manifest, the hook, the README, the main skill and its two reference pages. The two authoring skills in part | **Nothing.** Reading it means running Apple's command, which contacts Xcode and writes files |
| Contents | 33 skills. No hook, agent or MCP server | 3 skills, one hook that prints a short note at session start | Unknown. Apple documents the MCP server `xcrun mcpbridge` |
| Always-on cost | About 2,300 tokens | About 800 tokens | Unknown |
| License | Unity Companion License | MIT | Part of Xcode |
| Risks found | Four skills pre-approve every shell command (`allowed-tools: Bash`). The skill's install line pipes a download into a shell. The CLI sends an anonymous ping and crash reports. It can run C# in the open editor | The editor's MCP server runs any Python and can delete assets. Other programs of the same user can reach its port | Unknown |

We found nothing hidden or hostile in what we read. Both plugins say openly what they can do. One thing to watch: Unity's security notes
say that its agent plugin updates Unity's skills in the user's own folder when a session starts. The version we read has no such hook, so
a later one may.

We also tried our own hooks on typical calls. shell-guard blocks the `curl ... | bash` install line. It does **not** stop C# that
deletes assets through `unity command script eval`, and mcp-guard does not stop a delete or a Python script sent through Unreal's
`call_tool`: the harmful part is inside the editor's own language, which the guards do not read.

The same test found a fault in core: Unity and Unreal write `.sln` and `.csproj` files, so `/core:init` took such a project for a .NET
project.

## Decision

1. A plugin that is not Anthropic's may be **offered** without vendoring when all of these hold:
   - the maker of the platform publishes it, and it is about that platform;
   - it is in Anthropic's official catalog;
   - no plugin of this marketplace covers the platform;
   - we read it, and the list names the version and the date;
   - the project uses the platform, found by a file and not by a guess.
2. It is never pre-ticked and never installed without the user's tick. Before asking, `/core:plugins` says what it costs and what it may do.
3. The list and the detection live in core (`official-plugins.md` and `maker-plugins.mjs`). A test keeps the names and versions equal.
4. The catalog can move to a newer version at any time. `/core:plugins` compares the local copy with the version we read and says when
   they differ. It does not block: the user decides.
5. `unity` and `unreal-engine-skills-for-claude-code` are offered. **`xcode` is not**, because nobody here has read its content. It joins the
   list when someone has run Apple's command and reviewed the result.
6. `/core:init` ignores the solution files that Unity and Unreal generate.

Every other vendor plugin keeps the old rule: review, vendor, eval, ADR.

## Consequences

- We answer for the choice to offer, not for what the maker ships next. The version in the list ages. Read it again when the plugin's
  major version changes, and at each review of the catalog.
- Neither plugin was run. No Unity or Unreal editor was available, so whether they help is not proven here.
- The guards do not see into an engine's editor. The list tells the user to commit first and to keep permission prompts on.
