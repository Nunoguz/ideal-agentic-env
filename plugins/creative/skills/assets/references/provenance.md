# The provenance record: `assets/PROVENANCE.json`

One file per repository, created by `/creative:setup` (`creative.budget.assets.provenance` can move it). `asset-budget.mjs` reads it: a new or changed asset without a complete record fails `verify --full` and CI.

## Schema (version 1)

```json
{
  "version": 1,
  "assets": {
    "public/models/robot.glb": {
      "source": "https://sketchfab.example/models/robot",
      "author": "A. Modeler",
      "license": "CC-BY-4.0",
      "attribution": "\"Robot\" by A. Modeler, CC BY 4.0, credited in /credits",
      "date": "2026-12-13",
      "ai": false,
      "notes": "Fit: adjust (recoloured toward --color-accent). Optimized with gltf-transform optimize --compress meshopt --texture-compress ktx2."
    },
    "public/fonts/Display-*.woff2": {
      "source": "https://github.com/example-foundry/display",
      "author": "Example Foundry",
      "license": "OFL-1.1",
      "date": "2026-12-13",
      "ai": false
    },
    "public/images/hero-*.avif": {
      "source": "generated",
      "model": "<generator name and version>",
      "prompt": "docs/assets/prompts/hero.md",
      "license": "LicenseRef-Generator-Terms",
      "terms": "<URL of the generator's terms the day it was generated>",
      "date": "2026-12-13",
      "ai": true
    }
  }
}
```

| Field | Required | Meaning |
| --- | --- | --- |
| key | yes | A path from the repository root with `/`, or a glob (`*`, `**`, `?`, `{a,b}`) for files with one origin. An exact path wins over a glob. |
| `source` | yes | Where it came from: a URL, a store and its item id, `in-house`, or `generated`. |
| `author` | when `ai` is false | The person, studio or foundry that made it. |
| `model` | when `ai` is true | The generator and its version. |
| `prompt` | when `ai` is true | The prompt itself, or the repository path where it is kept (long prompts, seeds, settings). |
| `license` | yes | An [SPDX id](https://spdx.org/licenses/) (`CC0-1.0`, `CC-BY-4.0`, `OFL-1.1`, `Apache-2.0`, `MIT`) or `LicenseRef-<name>` for anything else (stock licences, a commercial font licence, `LicenseRef-Proprietary` for in-house work). |
| `date` | yes | `YYYY-MM-DD`: the day it was obtained or generated. Licences and generator terms change; the date says which version applied. |
| `ai` | yes | `true` when a generative model produced or substantially changed it. Upscaling or background removal with a model counts. |
| `attribution` | when the licence asks | The credit text and where the site shows it. |
| `terms` | recommended | Where the licence or the generator's terms are kept (a URL, or a copy under `docs/assets/licences/`). |
| `notes` | no | The fit decision, edits made, optimization commands. |

`unknown`, `TBD`, `n/a` and empty strings fail the check, as do dates that are not `YYYY-MM-DD`. A record for a file that no longer exists does no harm; remove it when you notice it.

## Licence notes

These are pointers, not legal advice. When in doubt, the asset stays out until the user (or their counsel) decides.

- **Fonts:** most open fonts are `OFL-1.1` (subsetting and converting to WOFF2 are allowed; a Reserved Font Name may forbid using the original name for a modified font, so keep the file name or check the licence). A commercial font needs a licence that covers web embedding, often per page view or domain: record the licence id or invoice reference in `terms`, never the licence key itself.
- **Creative Commons:** `CC0-1.0` needs nothing; `CC-BY-*` needs `attribution` shown somewhere a visitor can find; `-NC` (non-commercial) does not fit a commercial site; `-ND` (no derivatives) may forbid recolouring, cropping or remeshing: ask before adapting.
- **Stock and marketplaces:** record the licence the store granted for this item (`LicenseRef-<store>-<licence name>`) and the order or download id. Marketplace 3D models carry per-item licences: read the item, not the store's front page.
- **In-house work:** `LicenseRef-Proprietary`, with the author's name or team.
- **Written by a coding agent** (an SVG favicon, an icon or a pattern drawn as code): `source: "in-house"`,
  `license: "LicenseRef-Proprietary"`, `ai: true`, `model` (the agent's model name and version), the author as the
  person or team who asked for it, and the request in `prompt`.
- **Framework template assets** (the icons and splash screens `create-expo-app` or another starter ships): one glob
  key record per folder, with the template's package and version as `source`, its licence, and the date. Replace them
  before release; the record keeps them honest until then.
- **Fonts from npm** (`@fontsource/*` imported as CSS): the files stay in `node_modules`, so `asset-budget.mjs` never
  sees them and governance's dependency gate checks their licence instead (`OFL-1.1`). To bring them under the asset
  budget, copy the WOFF2 files you use into the app (for example `public/fonts/`) and record them.
- **AI-generated:** see `ai-assets.md`. Whether a generated asset is protected by copyright differs by country and is unsettled; record the generator's terms so the user can judge.

## Adopting the check in an existing project

`asset-budget.mjs` checks only assets added or changed since the base branch, so existing assets do not turn CI red on day one. On the base branch itself (a repository that commits straight to `main`), "changed since the base branch" means only uncommitted files: an asset committed without a record is not seen again. Run `--all` there before every push, and prefer branches and pull requests, where CI checks every asset the branch adds. Run `node .github/scripts/asset-budget.mjs --all` once to see the backlog, then record the existing assets, folder by folder, with glob keys where one origin covers many files.
