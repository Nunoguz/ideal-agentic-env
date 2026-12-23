# ai-features

> **Status:** Experimental, 0.2.0. It becomes stable after a product, or a demo against a real provider, has used it through a release (ADR-0012, ADR-0030).

For products that call a language model: a summary, a classification, an assistant that acts. It is not about using Claude Code itself. It works with any
provider and with TypeScript, JavaScript, C#, Java, Kotlin and Python code.

## What it does

- **The rule `ai-features.md`,** loaded only with AI code: limits for every call, what to do with an answer before using it, prompt injection, tools and approval,
  personal data, tests.
- **The register `ai-features.json`:** every model with its price and the date it was read, and every feature with its limits. The product reads its limits
  from this file and CI checks the same file.
- **Law layer: `ai-check`** in `verify.fast`, so Claude's Stop hook, the terminal and CI run it. No network, no cost.

| Rule | Fails when |
| --- | --- |
| `register`, `model`, `limit` | the register is missing or incomplete, a limit or budget is not set, one call can cost more than a user's day |
| `tool` | a tool with an effect needs no approval and gives no reason |
| `personal-data` | personal data goes to a provider that `docs/compliance/data-inventory.md` does not name |
| `outside-provider` | an SDK import or a provider's host outside `**/ai/provider/**` |
| `no-output-limit`, `no-time-limit` | provider code that sets none |
| `answer-sink` | `eval`, a program start, raw HTML or raw SQL in `**/ai/**` |
| `key-in-browser` | a provider key in a public variable (`NEXT_PUBLIC_`, `VITE_`, …), or an SDK told to run in the browser |
| `key-in-ci` | a provider key in a workflow that starts by itself, or in the environment of such a job |
| `stale-price`, `model-id` | *(warnings)* a price older than 90 days; a model id outside the register |

A line that is really safe is accepted next to it: `ai-check: allow <rule> <reason>`.

- **Law layer: `ai-eval`** in `verify.full`. It runs the real feature on a golden set, and a small server on this machine answers from recordings: no key, no network, no billed call. It fails
  when a feature has no golden set, when an attack case fails, when too few cases pass, when a request changed and has no recording, and when a request has no output limit, a higher one than the
  register, or another model. It works on HTTP, so the language and the SDK do not matter.
- **Live runs only with a yes and a cap:** `ai-eval.mjs --live --max-usd <n>`. The worst case is reserved before every call. It is refused in a CI job that starts by itself, and core asks before Claude runs it.

### The register

```json
{
  "models": {
    "small": {
      "provider": "anthropic",
      "id": "<exact id from the provider's page>",
      "usdPerMillionInput": 0,
      "usdPerMillionOutput": 0,
      "checkedOn": "<the day you read the page>",
      "source": "<the pricing page>"
    }
  },
  "features": {
    "support-assistant": {
      "purpose": "Answers questions about the customer's own orders and can propose to cancel one.",
      "model": "small",
      "maxInputBytes": 20000,
      "maxOutputTokens": 1500,
      "timeoutMs": 30000,
      "maxCalls": 4,
      "dailyUsd": 20,
      "dailyUsdPerUser": 0.5,
      "personalData": ["contact", "order history"],
      "tools": {
        "find_orders": { "effect": "read" },
        "cancel_order": { "effect": "write", "approval": "user" }
      }
    }
  }
}
```

`maxInputBytes` is bytes of UTF-8, because a token of text is at least one byte: bytes × price is then the most the input can cost, in every language.
`timeoutMs` and `maxCalls` cover one user request with all its retries and tool calls. For a model you host yourself the prices are 0.

## Skills

| Component | How it runs | What it does |
| --- | --- | --- |
| `setup` | `/ai-features:setup` | Installs the rule, the register and the two checks, add-only. |
| `ai-feature` | when you ask for such a feature | Decisions, limits, a gateway with a budget, validated answers, tools with approval, masking, and the way without the model. TypeScript tested in CI against a local server and PostgreSQL. |
| `ai-eval` | when a prompt, tool or model changes | Golden set, attack cases, recorded answers, estimate and capped live runs. |

## Installation

Run `/core:init` first and tick `ai-features`, or install it by hand:

```bash
claude plugin install ai-features@ideal-agentic-env --scope project
```

Then run `/ai-features:setup` in Claude Code. The reasons behind the decisions: [ADR-0030](../../docs/adr/0030-ai-features-plugin.md).

## What it does not cover

- **A proof against a real provider.** The code and the runner were tested with local servers that speak like one. The field names come from the documentation (checked 2026-12-23).
- **Tested code for .NET, Java and Python.** The behaviour and the tests are described; the code is TypeScript. The two checks work with every language.
- **Judging style or tone.** Expectations are ones a program can check. There is no second model as a judge, because it would cost money and needs a test of its own.
- **Streaming to the page.** Described, without code.
- **Following data through the code.** `ai-check` matches text: an answer that passes through three functions before it reaches the database is not seen.
- **How a provider's API works.** For Claude use Claude Code's `/claude-api`; for others the provider's documentation.
- **Search over your own documents (RAG),** embeddings, fine-tuning, voice, image generation, agent frameworks, and hosting a model.
- **Legal decisions.** Contracts, transfers abroad and duties under the EU AI Act belong to your DPO and lawyer. The inventory and the DPIA are in `governance`.
- **Go, Ruby, PHP and Rust.** Their files are not searched. The register and the workflow check work with every language.
