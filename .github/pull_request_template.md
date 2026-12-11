## What changed, and why?

<!-- A short summary. Link the related ADR or issue, if any. -->

## Plugins and versions

| Plugin | Old → new version | Breaking? |
| --- | --- | --- |
|  |  |  |

## Checklist

- [ ] `npm run check` is green locally
- [ ] Every changed plugin has a higher `plugin.json` version and a `CHANGELOG.md` entry
- [ ] A breaking change bumps the major version and has a migration note
- [ ] A new hook has tests for its block and allow paths, and says whether it fails closed or open
- [ ] New always-on content (a skill description, injected text) has its context cost justified
- [ ] Third-party content was reviewed, vendored and recorded in an ADR
- [ ] No change processes personal data, or the data inventory is updated (the compliance gate reads this box as an attestation)
