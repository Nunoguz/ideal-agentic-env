---
name: ai-feature
description: Build or review a feature of the product that calls a language model - a summary, classification, extraction, chat or assistant with tools - with limits, a budget, validated answers, approval for actions, and masked personal data, for any provider. Use when asked to add, change, secure or make cheaper such a feature. Not for calling Claude Code itself.
---

# Build a feature that calls a language model

The rule `ai-features.md` says what must hold. This skill is the way there.

| Topic | Read |
| --- | --- |
| Decisions before code, and the prompt | `references/design.md` |
| The gateway, the budget, one provider adapter, masking (tested TypeScript) | `references/gateway.md` |
| Tools, approval, a whole example feature (tested TypeScript) | `references/tools.md` |
| What each provider calls its limits, stop reasons and usage; what it keeps | `references/providers.md` |
| C#, Java, Python, or an SDK or framework instead of the adapter | `references/other-stacks.md` |

1. **Look first.** Is there a gateway, an `ai-features.json`, an SDK in the dependencies? Extend it. No register: `/ai-features:setup` installs it; ask the user to run it.
2. **Ask whether it needs a model.** A rule, a search or a template is cheaper, faster and always gives the same result. Say so if it would do.
3. **Decide.** Fill in the table of `design.md` with the user. Ask only what the code does not answer. Start with the smallest form: one call without tools, then tools that
   read, and tools that write last.
4. **Register the feature** in `ai-features.json` before the code: limits, budgets, personal data, tools. Read the model id and the price from the provider's page today; never from memory.
   Personal data: the data inventory first (governance `data-inventory`). Tools that write, or content from strangers: the threat model too (governance `threat-model`).
5. **Build.** The provider's code in `**/ai/provider/**`, everything else through the gateway. New tables through a migration (`data-sql`). For the API itself use the provider's
   documentation; for Claude the `/claude-api` skill.
6. **Build the way without the model:** what the user sees when it is refused, too slow, over budget or down.
7. **Test the bad answers** against a server on this machine that speaks like the provider. The list is at the end of `gateway.md` and `tools.md`. No test calls a provider.
8. **Golden set:** the `ai-eval` skill.
9. **Prove it:** `node scripts/verify.mjs --full`. Report what was tested, and that no real provider was asked if that is so. A first real call is billed: ask the user, with the
   most it can cost.
