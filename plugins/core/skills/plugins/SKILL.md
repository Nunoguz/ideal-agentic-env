---
name: plugins
description: Add or remove ideal-agentic-env plugins in a project that /core:init has set up - show what is enabled, let the user tick plugins on or off, install and set up the added ones, take back the removed ones' rules, CI blocks and verify steps, then verify. Use only when the user runs /core:plugins or explicitly asks to add, remove or change the project's ideal-agentic-env plugins.
disable-model-invocation: true
argument-hint: "[--add a,b] [--remove a,b]"
---

# Add or remove plugins

The work is done by core:init's script, `<core>/skills/init/scripts/bootstrap.mjs`, where `<core>` is this plugin's root (two directories above this skill).

1. **Check the project.** `.claude/ideal-agentic-env.json` must exist. If it does not, tell the user to run `/core:init` instead and stop.
2. **Current state.** Run `node "<core>/skills/init/scripts/bootstrap.mjs" --target . --detect --dry-run --json`. `plugins` lists what the project has now plus what it would detect. `makerPlugins` lists the plugins of Unity, Epic and Apple that fit the project (step 6).
3. **Pick.** If the user passed `--add` or `--remove`, use them. Otherwise ask with one AskUserQuestion call, multiSelect, using the same four questions and options as core:init (Backend, Frontend and mobile, Data, operations and growth, Checks and games). Mark the enabled plugins " (enabled)" and the detected ones " (detected)", and say that ticking adds a plugin and unticking an enabled one removes it. `core`, `governance` and `work-github` cannot be removed; never offer them. `creative` needs `design`: picking it keeps or adds `design`, and `design` cannot be removed while `creative` stays.
4. **Confirm a removal.** List what removing takes back: the plugin's `.claude/rules/<plugin>/`, its blocks in `ci.yml`, its verify and format entries, and its unedited managed files. Ask for a yes.
5. **Apply.** Run `node "<core>/skills/init/scripts/bootstrap.mjs" --target . --add <a,b> --remove <c>` (leave out an empty flag). Report what was installed, removed, cleaned and kept, the setups' notes and the `verify --fast` result. Give any "run by hand" command exactly.
6. **Offer official plugins.** Read `references/official-plugins.md`. If any "offer when" matches the project and the plugin is not installed, or `makerPlugins` is not empty, ask once more with AskUserQuestion, multiSelect, nothing ticked: "Optional official plugins". Name the publisher in each option. Before asking about a maker's plugin, tell the user what that file's "Say first" column says, and what its `catalog` value means. Install only the ticked ones, at project scope, with the command in that file. If `claude plugin marketplace list` does not show `claude-plugins-official`, give the user `claude plugin marketplace add anthropics/claude-plugins-official` to run first. Skip this step when nothing matches.
7. **Hand over.** Restart Claude Code to load or unload the plugins. Commit the change on a branch and open a PR (ask first).
