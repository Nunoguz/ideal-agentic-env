# ADR-0032: An appsec plugin for the security of the application itself

- **Status:** Accepted (packages A2 and A3 of [the expansion plan](../plans/2026-12-expansion.md); decision E1)
- **Date:** 2026-12-24
- **Related:** [ADR-0006](0006-stack-contract.md), [ADR-0008](0008-managed-files-and-refresh.md), [ADR-0012](0012-v1-versioning-promise.md), [ADR-0015](0015-plugin-evals.md)

## Context

`governance` scans for secrets, vulnerable packages and known code patterns, and can run a ZAP baseline. The stacks tell Claude to
set security headers. Nothing proves that the running application sends them, that a policy does not break the page, or that
somebody outside can report a hole. Our own Nuxt fixture showed the gap: it had a content security policy, passed every check,
and in a browser the page never became interactive, because the policy blocked the framework's inline script.

`governance` has 895 of its 900 always-on tokens in use, and more skills will follow (ASVS, abuse tests, mobile).

## Decision

1. **A new plugin, `appsec`,** a contract plugin like `ai-features`: `stack.json`, one path-scoped rule, a user-only `setup`, checks as
   managed scripts. It depends on `core`. It is picked, never detected.
2. **Measure the running production build, not the source.** `header-check` starts it, as `web-vitals` does, and reads real answers on
   this machine only. It runs in `verify.full`, so CI is the law layer. Zero dependencies: a header needs no browser.
3. **It checks that a policy works, not only that it exists:** a nonce must differ between two answers, and the page's own inline
   scripts must be allowed.
4. **Errors and warnings.** An error is something an attacker can use or a page that is broken. A policy that only reports, a missing
   HSTS on a local build or a version in a header is a warning. An accepted finding needs a reason in the protected settings file.
5. **It is silent until configured.** Which pages matter is the project's knowledge. The step says "NOTHING CHECKED", so that nobody
   takes it for a pass.
6. **An expired `security.txt` fails the build, although only time passed.** Elsewhere time alone never turns a project red
   (ADR-0030). Here the date is a public promise that somebody reads the address, and the check warns for 30 days before.
7. **Contacts, times and legal promises come from the owner.** The skill asks and never fills them in. It drafts answers to a finder
   and never sends them.
8. **What stays elsewhere.**

   | Topic | Owner |
   | --- | --- |
   | Secret, code, package and ZAP scans, SBOM, threat model, access matrix, incident response | `governance` |
   | HTTPS, HSTS and open ports on the real server | `devops-selfhosted` |
   | Sign-in, sessions, rate limits, uploads in code | the `stack-*` plugins |
   | Prompt injection and model output | `ai-features` |

9. **ASVS: the list is fetched, the record is ours (0.2.0).** The official text is CC BY-SA 4.0, so an MIT plugin does not ship it. The script
   takes it from OWASP's repository at a fixed commit and refuses another checksum. The record holds ids, section names and the team's
   evidence. "Met" without an existing file fails `verify --fast`: this is the law layer for "never claim what is not proven".
10. **Abuse tests live in the project's own test suite,** not in a scanner: only the project knows who may do what. The fixtures plant one
    hole at a time and prove that the helper reports it.
11. **The mobile check reads the finished package** with its own small readers for Android's and Apple's formats, so it needs no SDK and
    works on what EAS built. It is run by the skill before a release and not in `verify`, because most checks have no build at hand.
12. **Experimental** (0.x) until a real product has used it through a release.

## Consequences

- An existing project sees findings on the first run after it names its pages.
- `verify --full` starts the application once more. That takes a few seconds and needs a free port.
- The check reads HTML with patterns, not with a browser. A script added at run time is not seen, so the skill asks for one look at the
  console.
- `/core:init` asks a fourth question, because each question holds four options.

## Considered and not done

- **Into `governance`.** No room in its budget, and a team without a web app would pay for it.
- **Only the ZAP baseline.** It needs Docker and an image, reports in its own words, and does not notice a policy that breaks the page.
- **A header library for every stack.** Another dependency. Each framework has its own place for headers.
- **Vendoring the ASVS list.** It would work offline, but mixes a share-alike text into an MIT plugin. `--list` covers offline machines.
- **`apkanalyzer` or MobSF.** The first needs Java and the SDK on every machine, the second a server of its own.
- **A default page list (`/`).** A project without a page at `/` would be red on the day of the setup.
