# ADR-0036: Files reached through MCP tools follow the file guards

- **Status:** Accepted (core 1.21.0)
- **Date:** 2026-12-25
- **Extends:** [ADR-0029](0029-mcp-guard.md)

## Context

read-guard keeps secret files out of the context, and edit-guard asks before a protected path changes. Both watch Claude Code's own
tools. The review of Apple's plugin ([ADR-0035](0035-plugins-from-a-platforms-maker.md)) showed that a file tool of an MCP server went
around them: `XcodeRead` on `.env` and `write_file` on `.claude/settings.json` passed without a word. ADR-0029 brought shell-guard's
answers to MCP tools, but not these two.

## Decision

1. **mcp-guard gives the file guards' answers** when the input of an MCP tool names a file:

   | Call | Answer |
   | --- | --- |
   | Reads, uploads, copies or moves a secret file, or puts it into git | denied |
   | Writes or deletes a secret file | asks |
   | Writes, deletes or moves something in a protected path | asks |
   | Changes a merged migration | denied |
   | Writes text that holds a secret | denied for known formats, asks for a likely one (edit-guard's rules) |

2. **The input decides, not the server.** Servers have no common schema. A field counts as a path when the last word of its name says so
   (`path`, `filePath`, `sourcePath`, `files`, `uri`, `destination` and similar), at any level of the input. URLs and text of several lines do not count.
3. **For secrets the tool's verb does not have to be known.** Naming a secret file is enough, and only a clear write is asked about
   instead of denied. For protected paths the tool's name has to hold a write verb, so reading `CLAUDE.md` stays free.
4. **A server may have its own root.** Xcode's paths start with the project's name, and some servers write `/` for the project. When the first
   folder of a path does not exist, the path is checked without that folder too.
5. **`ReadMcpResourceTool` is covered as well,** because a server can offer files as `file://` resources.

The lists of a project (`protectedPaths`, `secretFiles`, `migrations`) count here as they do for the other guards.

## Consequences

- **A safety net, not a wall.** The guard sees the call, not what the server does. It misses a path inside a script or a query, a file name used
  as a key, a folder read or a search that returns a secret file's lines, a tool whose name hides that it writes, and a link to a secret file. Those stay with
  Claude Code's permission prompts, the server's own limits, and CI's secret scan.
- A file tool that works on another repository (GitHub's, for example) gets the same answers for the same paths. For `.github/` that is wanted.
- The tests use the field names of the reference filesystem server and of Apple's skills. `ReadMcpResourceTool`'s `uri` field is not in the
  documentation we read. None of this was tried in a live session.
- False alarms: the rules gave no answer on 1,599 MCP calls (browser, simulator, artifact and documentation tools) that earlier sessions had made while
  this marketplace was built. None of them was a file server, so this says little about those.

## Rejected

- **A list of known servers and their fields:** out of date as soon as a server changes.
- **Denying every MCP file tool:** Apple's skills need them, and people would switch the guard off.
