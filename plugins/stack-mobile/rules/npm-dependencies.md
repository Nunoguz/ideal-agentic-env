# npm dependencies (shared by the npm stack plugins)

- Pick versions published at least 14 days ago (`npm view <pkg> time --json`). The project's Dependabot uses the same cooldown, and `upgrade-deps` checks it. One exception: a patch release of the same line from the official publisher that fixes a finding the security gate blocks may be taken at once; say which finding in the pull request.
- Commit the lockfile. CI installs with `npm ci`, never `npm install`.
- Do not add a dependency for what the platform already does: `fetch`, `crypto.randomUUID`, `structuredClone`, `node:test`.
- Keep `typescript` on 6.0.x. TypeScript 7 is the native compiler: it ships no `tsserver`, and its new JS API (since 7.1) is not the one existing tools use. `typescript-eslint` supports `<6.1.0`, and `typescript-language-server` needs `tsserver`. Move when `npm view typescript-eslint peerDependencies` accepts 7 and the project's other tools (for example `vue-tsc`) say they support it.
- TypeScript 6 no longer loads `@types/*` packages on its own: list them in `compilerOptions.types` (for example `["node", "jest"]`), or globals such as `describe` and `process` are missing.

## Install protection

`.github/scripts/install-guard.mjs` (a step of `verify --fast`) checks that the package manager's own settings are there: a 14-day release age, no unreviewed install script, no package from a git or tarball address. `--init` writes them and turns the check on.

- An install that fails with "no matching version … with a date before", `ESTRICTALLOWSCRIPTS`, "Refusing to fetch" or pnpm's and Yarn's equivalents is the protection at work. Never answer it by removing a setting, by `--before`, `--ignore-scripts`, `--force` or another flag, or by a different package manager. Choose an older version, review the script, or ask the user.
- The one exception above needs two entries: the package name in the manager's own list (npm `min-release-age-exclude[]=<name>`, a name without a version; pnpm `minimumReleaseAgeExclude`; Yarn `npmPreapprovedPackages`) and `{ "package", "reason", "until" }` in `installGuard.accept` of `.claude/ideal-agentic-env.json`. Ask first, and end it within a month.
- The release age is checked when a version is chosen. `npm ci` installs what the lockfile says, whatever its age, so review lockfile changes you did not make.

## Install scripts (`allowScripts`)

`allowScripts` in the root `package.json` records which dependencies may run `preinstall`, `install` or `postinstall`. npm 11.17 only prints a notice about an unreviewed script and runs it; npm 12 skips it with a warning. With `strict-allow-scripts=true` in `.npmrc` both stop the install.

- After adding a dependency that has an install script, read what the script does. Then run `npm approve-scripts <pkg>` at the workspace root (it writes a version-pinned entry), or `npm deny-scripts <pkg>` when the package works without it. npm 12 names them `npm install-scripts approve` and `deny`.
- `npm approve-scripts --allow-scripts-pending` (npm 12: `npm install-scripts ls`) lists what is not reviewed yet. Never use `--all` or `--dangerously-allow-all-scripts`. pnpm keeps the review in `allowBuilds`, Yarn in `dependenciesMeta.<pkg>.built`.
- A denied package that needs its script (native binaries such as `esbuild`, `sharp`, `@parcel/watcher`) fails when it is used, not when it is installed.
- Use npm 11.17 or newer. Node 24 ships npm 11; Node 22 ships npm 10, which ignores all of these settings.
