# AI-generated assets

The creative plugin never generates assets, calls a generation API or adds an MCP server for one (ADR-0025). The user generates with the tool they choose and accounts for it; this skill makes that accountable and keeps the result inside the art direction.

## Before generating

1. Read the Creative direction's visual keywords, imagery and avoid list. Help the user write a brief: subject, composition and crop per breakpoint, palette in token terms, light, texture, what must not appear. A generated asset that contradicts the direction costs more to fix than to brief.
2. Ask which tool they will use and check, with them, that its terms allow commercial use of outputs for this project, and whether they claim rights or require a credit. Save the terms' URL and the date.
3. Keep prompts, seeds and settings in the repository when they are long (`docs/assets/prompts/<name>.md`), so the asset can be regenerated or explained later.

## After generating

1. **Fit check** (SKILL.md step 2): artefacts (hands, text, logos, warped geometry), lookalikes of real people, brands or recognizable artworks, and consistency with the rest of the set. Reject or regenerate rather than ship a near miss.
2. **No real people or brands** without a release: a generated face that resembles a real person, or a logo, is not a free asset.
3. **Record it:** `ai: true`, `model` (name and version), `prompt` (text or path), `license` (`LicenseRef-<tool>-Terms` unless the tool grants a named licence), `terms`, `source: "generated"`, `date`. Edits made afterwards go in `notes`.
4. **Optimize** like any other asset (`optimize.md`). Generated images often come out at large sizes in PNG: export AVIF and WebP at the sizes the layout needs.
5. **Disclose** when the project's policy, the platform or the law asks for it (some jurisdictions and stores require labelling synthetic media). The record makes this a lookup, not an investigation.

## Generated 3D, textures and audio

The same record applies. Generated meshes are often dense and badly topologized: simplify (`gltf-transform optimize` with `--simplify`, or by hand in Blender) and check the triangle count against the scene's budget. Generated textures still go through KTX2. A generated sound needs the same licence check as an image.
