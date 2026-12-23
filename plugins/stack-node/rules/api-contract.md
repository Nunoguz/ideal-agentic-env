# API contract (stack-node)

The OpenAPI document is the contract between the backend and its clients (a mobile app, a web app, partners). A client
and a server that drift apart fail in production, not in tests.

- **One source:** generate the OpenAPI document from the route schemas (Fastify JSON schema with `@fastify/swagger`,
  NestJS `@nestjs/swagger`, zod with `zod-openapi` or similar), or write it first and validate the routes against it.
  Never maintain a hand-written document next to the code.
- **Committed and checked:** commit the generated document as `openapi.json`. The `api contract` verify step
  (`.github/scripts/contract-check.mjs`) compares it with the base branch and fails on a breaking change. Set
  `apiContract.generate` in `.claude/ideal-agentic-env.json` to the command that writes the document (for example
  `npm run openapi:generate`): the step runs it and fails when the committed copy was out of date.
- **An intended break** goes into `apiContract.accept` with the id the check prints and a reason. The repository owner
  decides; never add one to get a green check. To retire an operation, mark it `deprecated` with an `x-sunset` date:
  it may be removed after that date.
- **Generated clients:** the mobile and web clients get their types from the document (`openapi-typescript`, or a
  generated client); they are never hand-written. A monorepo regenerates them in the same pull request as the server
  change.
- **Breaking changes:** removing or renaming a field, an endpoint or an enum value, making an optional input required,
  or narrowing a type. Mobile apps stay installed for months: add the new shape, keep the old one until usage is gone,
  and version the endpoint (`/v2/...`) when a break is unavoidable.
- **Errors are part of the contract:** one error shape (for example RFC 9457 problem details) with stable codes the
  client can switch on; never leak stack traces.
- **Examples and limits:** document pagination, rate limits and authentication in the document, not only in prose.
