# ADR-0012: The v1.0 versioning promise and maturity labels

- **Status:** Accepted
- **Date:** 2026-11-24
- **Extends:** [ADR-0001](0001-marketplace-architecture.md) (semver per plugin)

## Context

In phases 0–4 every plugin was at 0.x. In 0.x any minor release may be breaking, so teammates could not know whether an
update would break their project. Phase 5's goal is to make the environment something the team can rely on.

The plugins are not equally mature. Some were proven end to end in real sample projects:

- iae-sample-fullstack,
- iae-sample-dotnet-vue,
- this repository's fixture CI.

Parts of others were never tested. For example, stack-mobile's screens behind sign-in and native builds were not
verified, and devops-selfhosted's Kubernetes profile was not tried in any project.

## Decision

### 1. Two labels

| Label | Version | Meaning |
| --- | --- | --- |
| **Stable** | ≥ 1.0.0 | Proven end to end in a real sample project or in fixture CI. The semver promise below applies. |
| **Experimental** | 0.x | Evidence is missing. Behaviour and files may change without notice. The marketplace description starts with `[experimental]` and the README's status line says "Experimental". |

When a stable plugin has an untested part (devops-selfhosted's Kubernetes profile, stack-java-spring's Gradle support),
the README calls that part "experimental" explicitly. Such a part is outside the semver promise.

### 2. The semver promise (stable plugins)

**A breaking change** is any change after which a project cannot keep working without doing something by hand. For
example:

- a skill's name or arguments,
- the `stack.json` contract and the `.claude/ideal-agentic-env.json` keys,
- the markers of the `ci.yml` regions,
- the paths of managed files,
- a hook blocking something it used to allow,
- a governance gate turning a green project red.

**Version rules:**

- **Major:** every breaking change. The CHANGELOG must have a **migration note**: what changed and what to do in the
  project (usually `/<plugin>:setup --refresh`).
- **Minor:** a backward-compatible new capability (a new profile, skill or rule).
- **Patch:** bug fixes and wording improvements.

**Security exception:** a security fix may arrive in a patch or minor release even when it is breaking. The CHANGELOG
says so under a "Security" heading, with a migration note.

### 3. The Law layer

`npm run validate` checks that:

- a `0.x` plugin's marketplace description starts with `[experimental]` and its README says "Experimental";
- a `≥ 1.0.0` plugin's description does not start with `[experimental]`;
- every version change has a section in the CHANGELOG (this already existed).

The presence of a migration note is protected today by text and PR review, not CI. It will be added to validate with the
first change that takes a major version.

### 4. Classification in phase 5

- **Stable (1.0.0):** core, governance, work-github, design, data-sql, stack-web, stack-node, stack-dotnet,
  stack-java-spring, devops-selfhosted.
- **Experimental:**
  - stack-mobile (0.1.x),
  - devops-selfhosted's Kubernetes profile,
  - stack-java-spring's Gradle support,
  - the cloud plugin template ([ADDING-A-CLOUD.md](../ADDING-A-CLOUD.md)).
- **Removed from the catalog:** the empty stack-python and data-nosql. They are reopened with `scripts/new-plugin.mjs`
  when a project asks ([PLAN §8.3](../PLAN.md)).

## Consequences

**Positive**

- A teammate sees in the catalog which plugins they can rely on.
- Whether an update is breaking can be read from the version number.
- Experimental parts do not hold back the stable ones.

**Negative**

- Every breaking change means a major version and a migration note, so more writing.
- The evidence that makes a plugin "stable" (a sample repository or a fixture) has to stay alive. Fixture CI runs
  weekly; the sample repositories are updated by hand.
