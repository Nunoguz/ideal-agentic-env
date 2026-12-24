---
name: api-endpoint
description: Add or change a Spring MVC endpoint end to end - request and response records, validation, authorization for the record, ProblemDetails errors, paging, the service call, the OpenAPI document and MockMvc tests against a real database. Use when asked to add, change or expose a REST endpoint, controller method or route in a Spring Boot service.
---

# Add a Spring MVC endpoint

The rules are in `.claude/rules/stack-java-spring/`. The code to start from is in `references/endpoint.md`: read it first, then
follow the project's own controllers where they differ.

1. **Module.** Decide which Spring Modulith module owns the data. The controller goes into its `internal` package. A new area is the
   `new-module` skill's job.
2. **Contract first.** Method, path, request and response records, every status. Never bind or return an entity. Changing an existing
   endpoint: a removed or renamed field and a new required input break clients; ask the user before that.
3. **Validation.** Bean Validation on the request record (`@Valid`) and on parameters. Cap `limit`. Use wrapper types (`Long`) with
   `@NotNull`: a missing `long` becomes 0 and passes.
4. **Authorization.** The request is refused without a sign-in by the filter chain. Then check this record: the user comes from the
   `Principal`, and the query itself names the owner, so somebody else's record is simply not found (404). A role goes on the service
   method with `@PreAuthorize`, and into `docs/compliance/access-matrix.md` (governance `access-matrix`).
5. **Service.** `@Transactional` on its public method. Two requests at the same moment: let a unique constraint decide, not a query
   before the insert.
6. **Errors.** ProblemDetails with a stable `type`. An exception that can pass through another module's controller is handled in a
   `@RestControllerAdvice`, not in one controller.
7. **Personal data.** When the endpoint returns or changes data that the inventory marks as personal: an audit entry (governance
   `audit-logging`), and check `docs/compliance/data-inventory.md`.
8. **Tests.** Success, each invalid input that matters, 401, another user's record, not found, the conflict, and paging to the end.
9. **Prove it.** `node scripts/verify.mjs --full`. A test writes `openapi.json`; commit it. The `api contract` step lists what the change
   breaks for existing clients.
