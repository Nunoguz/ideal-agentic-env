# ADR-0030: An ai-features plugin for products that call a language model

- **Status:** Accepted (with package A1 of [the coverage plan](../plans/2026-12-coverage.md); decision K2)
- **Date:** 2026-12-23
- **Related:** [ADR-0006](0006-stack-contract.md), [ADR-0012](0012-v1-versioning-promise.md), [ADR-0015](0015-plugin-evals.md), [ADR-0022](0022-growth-plugin.md)

## Context

Teams put language models into their own products: a summary, a classification, a support assistant, an assistant that
acts. The first version is a few lines of code, and it hides four problems that no other plugin covers:

- **The answer is input.** Text the model reads (a mail, a web page, a tool result) can steer it. The OWASP Top 10 for LLM
  Applications 2026 puts prompt injection first and excessive agency third, and no provider promises that a prompt stops
  an injection. What limits the damage is what the code allows an answer to do.
- **A call has no natural end.** It can take minutes, retry, loop over tools and cost money each time (OWASP: unbounded
  consumption). SDK defaults are generous: ten minutes and two retries in Anthropic's.
- **Data leaves the company.** A prompt with a customer's message is a transfer to a processor, often abroad.
- **It cannot be tested like other code.** Answers vary, and a test that calls the provider costs money on every push.

The refresh plan (§4) named this the best next plugin, and the owner accepted it in the coverage plan (K2).

## Decision

1. **A new plugin, `ai-features`,** for code that calls a model inside a product. It is a contract plugin like `growth`:
   `stack.json`, a path-scoped rule, a user-only `setup` and a check that ships as a managed script. It depends on `core`.
   It is not about using Claude Code, and not about training or hosting models.
2. **Provider-neutral.** The rules, the register and the checks do not depend on a provider. Provider facts (field names,
   retention) live in a reference with a "checked on" date and links to the official pages. The API itself is not
   explained: for Claude that is the built-in `/claude-api` skill, for others the provider's documentation.
3. **One register, `ai-features.json`,** in the project. It names every model (id, price, the date and page where the price
   was read) and every feature (limits, budgets, personal data sent, tools and whether each one writes). The product reads
   its limits from this file at run time and CI checks the same file, so the reviewed number is the number that applies.
   Model ids and prices are the project's data. The plugin ships none, because they would go stale unnoticed.
4. **Provider code in one place.** Only files under `**/ai/provider/**` may import a provider's SDK or name its host.
   Everything else goes through the project's gateway, which applies the register.
5. **Law layer: `ai-check`** in `verify.fast`. It fails when
   - a provider is called outside the provider folder, or a call there sets no output limit or no time limit;
   - a feature has no limits or budgets, or a tool that writes needs no approval and gives no reason;
   - personal data goes to a provider that the data inventory does not name;
   - code under `**/ai/**` hands text to a shell, `eval`, raw HTML or raw SQL;
   - a provider key can reach a browser, or an automatic CI job.
   Old prices and model ids written outside the register are warnings: time alone must not turn a green project red.
6. **CI never makes a billed call.** No key exists in a job that runs by itself (decision 5). Package A2 adds an eval runner
   that answers from recordings, and that refuses a request without an output limit whatever language sent it.
   It records HTTP and not SDK calls: one runner serves every language, and what is checked is what would be billed. A
   live run is a person's decision: a cap in dollars, never in a job that starts by itself.
7. **Approval belongs to the user, not to the model.** An action with an effect is stored and shown with its exact
   arguments; a separate, authenticated request runs it once. A sentence such as "the user confirmed" in a conversation
   never counts.
8. **What stays elsewhere.**

   | Topic | Owner |
   | --- | --- |
   | Data inventory, transfer abroad, DPIA, threat model, audit log | `governance` |
   | Secrets in files, dangerous commands, the verify loop | `core` |
   | Sign-in, rate limits, jobs, live updates, idempotency | the `stack-*` plugins' `service-feature` |
   | Tables and migrations for budgets and approvals | `data-sql` |
   | Traces, dashboards, alerts | `devops-selfhosted` |
   | How the interface looks | `design` |

9. **Experimental** (0.x) until one product, or a demo that calls a real provider with the owner's yes, has used it through
   a release: a live recording, a budget that was really reached, and an approval in a real interface.

## Consequences

- A project gets CI failures for the mistakes above in any of the languages here. The source checks match text: they find
  imports, hosts and calls, not data flow. A renamed wrapper or an answer that is passed on through three functions is not
  seen. The rule and the reviewers cover that part.
- An existing project will see findings on the first run. Each is fixed, or accepted in the file with a reason.
- The register is one more file to keep. It replaces constants scattered through the code and answers "what do we send
  where, and what can it cost" in a review.
- Budgets are computed from the register's prices. They stop runaway use. They are not an invoice.

## Considered and not done

- **Adding the topic to the `stack-*` plugins.** Three copies of the same rules, and every backend would pay for them.
- **A library or an AI gateway product.** Another dependency or service in the path of every prompt. The code a project
  needs is small, and is shown in the skill of package A2.
- **A second model as the judge of answers.** Billed, and it needs an eval of its own. Expectations are checked by a program;
  people read the recordings.
- **An SDK in the reference code.** The example adapter is plain `fetch`: no dependency, no hidden retry, and it runs in this
  repository's own tests. The reference says how to use the official SDK instead.
- **An injection detector as the defence.** Useful as one more layer, never as the reason to allow an action.
- **Hooks.** Nothing here has to be stopped while Claude edits; the check runs in the Stop hook through `verify.fast`.
- **Retrieval (RAG), fine-tuning, voice, images, hosting a model, agent frameworks.** Not needed for the first version;
  the README names them.
