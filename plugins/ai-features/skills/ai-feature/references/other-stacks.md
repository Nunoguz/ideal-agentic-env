# C#, Java, Python, SDKs and frameworks

**Guidance, not tested code.** The TypeScript in `gateway.md` and `tools.md` is the tested description of the behaviour. Port the behaviour, and its test list with it: a local HTTP server in the
role of the provider works in every language. `ai-check` and `ai-eval` do not care which language made the call.

What must survive the translation:

1. Read the limits from `ai-features.json` at the start; a missing one stops the start.
2. Reserve the worst case in one SQL statement, call, settle. A call that failed keeps its reservation.
3. One deadline over the whole request, handed to the HTTP client, the SDK and the tools.
4. Retries of the SDK off.
5. The stop reason before the text.
6. Parse against a type that refuses unknown fields.
7. Tools come from the register. A tool that writes stores a proposal.

| | .NET | Java, Spring | Python |
| --- | --- | --- | --- |
| Deadline | `CancellationTokenSource.CreateLinkedTokenSource(requestAborted)` with `CancelAfter`; pass the token everywhere | a timeout of the client **and** `orTimeout` on the future or a `@TimeLimiter`; interrupting a thread does not stop every client | `asyncio.timeout` around the whole request, and the client's own timeout |
| Strict parsing | `JsonSerializerOptions.Strict`, or `UnmappedMemberHandling.Disallow` with `required` members | Jackson `FAIL_ON_UNKNOWN_PROPERTIES`, records with Bean Validation | Pydantic with `extra="forbid"` and `strict=True` |
| Budget | a raw `INSERT … ON CONFLICT` or `UPDATE … WHERE`; not read, compare and `SaveChanges` | `JdbcClient` with the same statement; not a JPA entity without a lock | the driver's `execute` with the same statement |
| Fake provider in tests | a `WebApplication` on port 0, or an `HttpMessageHandler` | a JDK `HttpServer` on port 0 | `http.server` on port 0 |

## Frameworks (Microsoft.Extensions.AI, Agent Framework, Spring AI, LangChain4j, Vercel AI SDK, LangChain)

Useful for the adapter. They sit **under** the gateway, never beside it. Look these up in the documentation of the installed version, because the defaults change:

- **Automatic tool calls.** Most of them run a tool as soon as the model asks. Turn that off for tools that write, or register only the variant that stores a proposal.
- **Retries and the number of rounds.** Both have a default. Set them, and make them count.
- **The stop reason.** Some only give the text. If you cannot see why it stopped, do not use that call.
- **Telemetry.** Some record prompts and answers when tracing is on. Turn the content off.
- **Memory and stores** keep conversations. That is personal data with a retention period.

They are imported in `**/ai/provider/**`, like an SDK. `ai-check` knows their names.
