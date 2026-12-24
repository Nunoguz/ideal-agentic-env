# What providers call it

Checked on 2026-12-23 in the official documentation, linked below. It names fields, because a wrong name is a limit that does not exist. It has no models and no prices: those are in the project's register,
read on the day they are needed. **Open the page before you write an adapter; this table can be old.**

| | Anthropic Messages | OpenAI Responses | Google Gemini `generateContent` |
| --- | --- | --- | --- |
| Output limit | `max_tokens` (required) | `max_output_tokens` | `generationConfig.maxOutputTokens` |
| Reasoning inside that limit | yes | yes | yes |
| Finished | `stop_reason`: `end_turn`, `stop_sequence` | `status: "completed"` | `finishReason: STOP` |
| Asks for a tool | `stop_reason: tool_use` | an output item of type `function_call` | a part with `functionCall` |
| Cut off | `max_tokens`, `model_context_window_exceeded` | `status: "incomplete"`, `incomplete_details.reason: "max_output_tokens"` | `MAX_TOKENS` |
| Refused or filtered | `refusal` | a content item of type `refusal`; `incomplete_details.reason: "content_filter"` | `SAFETY`, `RECITATION`, `PROHIBITED_CONTENT`; a blocked prompt has `promptFeedback.blockReason` and no candidate |
| Not usable, status 200 | `schema_enforcement_failed`: run no tool of it | | `MALFORMED_FUNCTION_CALL`, `MALFORMED_RESPONSE`, `CONTINUATION` and more: only `STOP` is finished |
| Usage | `usage.input_tokens`, `output_tokens`; cached input is counted apart (`cache_creation_input_tokens`, `cache_read_input_tokens`) | `usage.input_tokens`, `output_tokens` (reasoning included) | `usageMetadata.promptTokenCount`, `candidatesTokenCount`, `thoughtsTokenCount` (add the last two) |
| Structured answer | `output_config.format`, `type: "json_schema"` | `text.format`, `type: "json_schema"`, `strict: true` | `generationConfig` with `responseMimeType: "application/json"` and a schema field; its page says which |
| Trains on API data by default | no | no | paid: no. **Unpaid: yes, and people may read it** (its terms differ for the EEA, Switzerland and the UK, where only the paid service may be offered to users) |
| Keeps API data | deleted within 30 days by default; some models and features differ | abuse logs up to 30 days; stored responses 30 days unless `store: false` | paid: logged "for a limited period of time" |

Notes

- **Anthropic SDKs:** default timeout ten minutes, two retries, and a timeout is retried. Set `maxRetries: 0` and pass a signal. API version `2026-10-21` refuses `temperature`, `top_p` and `top_k`.
  Content from others belongs in `tool_result` blocks, JSON-encoded.
- **OpenAI:** a refusal can come with `status: "completed"`: look for the content item. The Chat Completions API has other names; read its page.
- **Google:** recommends its Interactions API for new projects. The names above are those of `generateContent`.
- **Others and your own servers** (Mistral, Cohere, Ollama, vLLM, the clouds): find the same rows in their documentation before the first call. An "OpenAI-compatible" address may ignore a
  field it does not know: test with a small limit that the answer really stops.
- **Azure, Amazon Bedrock and Google Cloud** sell some of the same models with contracts, regions and retention of their own. For personal data the contract with *them* counts.

Pages

- Anthropic: [stop reasons](https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons), [structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs),
  [API versions](https://platform.claude.com/docs/en/api/versioning), [content from others](https://platform.claude.com/docs/en/test-and-evaluate/strengthen-guardrails/mitigate-jailbreaks),
  [data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention)
- OpenAI: [reasoning and limits](https://developers.openai.com/api/docs/guides/reasoning), [structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs), [function calls](https://developers.openai.com/api/docs/guides/function-calling), [your data](https://developers.openai.com/api/docs/guides/your-data)
- Google: [generateContent](https://aistudio.google.com/api-reference/generate-content), [terms](https://aistudio.google.com/docs/terms)
- Risks: [OWASP Top 10 for LLM Applications 2026](https://genai.owasp.org/resource/owasp-genai-llm-top-10-2026/)
