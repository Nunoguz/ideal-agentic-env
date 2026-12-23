// Writes openapi.json from the route schemas. No database: building the app opens no connection.
import { writeFileSync } from "node:fs";
import pg from "pg";
import { buildApp } from "./app.ts";

const app = await buildApp(new pg.Pool(), { publicOrigin: "https://app.example", webhookSecrets: [], uploadDir: "." });
await app.ready();
writeFileSync(new URL("../openapi.json", import.meta.url), `${JSON.stringify(app.swagger(), null, 2)}\n`);
await app.close();
