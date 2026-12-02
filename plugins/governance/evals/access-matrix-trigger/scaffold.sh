#!/bin/sh
# A small invoicing service with roles, so the request lands in a real codebase instead of an empty folder.
# Shared file: the source of truth is shared/evals/scaffold-service.sh in the marketplace repo (npm run sync).
set -e
mkdir -p src/auth src/invoices src/routes docs/plans test
cat > package.json <<'JSON'
{ "name": "billing-api", "private": true, "type": "module", "scripts": { "test": "node --test" }, "dependencies": { "fastify": "^5.0.0" } }
JSON
cat > src/server.ts <<'TS'
import Fastify from "fastify";
import { invoiceRoutes } from "./routes/invoices.js";
export const app = Fastify();
app.register(invoiceRoutes, { prefix: "/invoices" });
TS
cat > src/routes/invoices.ts <<'TS'
import type { FastifyInstance } from "fastify";
import { listInvoices, getInvoice } from "../invoices/service.js";
export async function invoiceRoutes(app: FastifyInstance) {
  app.get("/", async (req) => listInvoices(req.headers["x-tenant-id"] as string));
  app.get("/:id", async (req) => getInvoice((req.params as { id: string }).id));
}
TS
cat > src/invoices/service.ts <<'TS'
export type Invoice = { id: string; tenantId: string; total: number; lines: { description: string; amount: number }[] };
const store = new Map<string, Invoice>();
export const listInvoices = (tenantId: string) => [...store.values()].filter((i) => i.tenantId === tenantId);
export const getInvoice = (id: string) => store.get(id) ?? null;
TS
cat > src/auth/roles.ts <<'TS'
export const roles = {
  admin: ["invoice:read", "invoice:write", "user:manage"],
  accountant: ["invoice:read", "invoice:write"],
} as const;
export type Role = keyof typeof roles;
export const can = (role: Role, permission: string) => (roles[role] as readonly string[]).includes(permission);
TS
mkdir -p prisma
cat > prisma/schema.prisma <<'PRISMA'
datasource db { provider = "postgresql" url = env("DATABASE_URL") }
model Invoice { id String @id tenantId String total Int customerEmail String createdAt DateTime @default(now()) }
PRISMA
printf '# Plans\n\nImplementation plans, one file per piece of work.\n' > docs/plans/README.md
printf 'import { test } from "node:test";\ntest("placeholder", () => {});\n' > test/invoices.test.js
