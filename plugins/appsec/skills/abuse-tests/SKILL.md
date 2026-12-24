---
name: abuse-tests
description: Write tests that try to misuse an API - read and change another user's or tenant's records, call admin functions, act without a session, set fields the server owns, exceed limits - from the project's access matrix. Use when asked to test authorization, IDOR, BOLA, tenant isolation, mass assignment or rate limits, after adding an endpoint or role, or as evidence for ASVS V8 ("yetki testi", "başkasının kaydına erişebiliyor mu").
argument-hint: "[feature or endpoint]"
---

# Abuse tests

Functional tests show that the right user can. These show that everybody else cannot, for every endpoint, and that a new endpoint fails the build until somebody decides who may call it. They run against the test instance of this project only. Never send such requests to a running production or a system of somebody else.

## 1. The matrix

1. Read `docs/compliance/access-matrix.md`. Without one, derive the roles and the endpoints from the code, show the table and let the user correct it. What a role may do is the user's decision, not what the code does today. With governance installed, its `access-matrix` skill keeps the file.
2. Note for each endpoint: who may call it, whether the record has an owner or tenant, and which answer the others get. Another user's record gets the same answer as an unknown id (404), so that nobody learns which ids exist.

## 2. The tests

Copy the helper of the project's stack and write one matrix test per feature:

| Stack | Reference |
| --- | --- |
| Node (NestJS, Fastify, Express, Next.js) | `references/node.md` |
| ASP.NET Core | `references/dotnet.md` |
| Spring Boot | `references/spring.md` |

Cover, for every endpoint with an id, also those below it (`/orders/{id}/files/{fileId}`):

1. **Records:** another user, another tenant and nobody signed in, for read, change and delete. Compare the stored record before and after: an endpoint can change something and then answer 404.
2. **Functions:** each admin or staff action with an ordinary user.
3. **Fields:** `id`, the owner, the tenant, the role, prices, status, `createdAt`, one at a time in create and change requests. Read the result from the database, because the answer may leave a column out.
4. **Lists, search, export:** only the caller's records come back. A page size beyond the limit is refused or cut.
5. **Coverage:** the operations of the OpenAPI document minus the matrix is empty. Public endpoints are listed by name.
6. **Limits:** sign-in, codes by mail or SMS, uploads and expensive queries answer 429 after the limit, counted per account as well as per address.

Send valid bodies. Otherwise the test sees a validation error and the missing permission stays hidden. Use the project's real sign-in in the tests, not a switch that turns authorization off.

## 3. Prove that they notice

Break one check on purpose (remove the owner from one query, one role from one endpoint), run the tests, see them fail, and put it back. Do this once per kind of test. A test that never failed proves nothing.

## 4. A finding

A failing row is a hole in the application, not a wrong test. Report who can do what, with `path:line`. Fix the central place (the query that takes the owner, the guard) rather than one endpoint, and look for the same mistake elsewhere. If the hole is in production, tell the user first: with personal data, governance's `incident-response` applies.

## 5. Report

Endpoints covered, holes found and fixed, what is not covered (background jobs, files served by a storage host, GraphQL fields, WebSocket messages), and the test names for the access matrix and `docs/security/asvs.md`.
