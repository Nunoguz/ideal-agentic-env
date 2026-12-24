import { writeFileSync } from "node:fs";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { memoryDeps } from "./memory-deps.js";

/** The method's name is the operation's id: generated clients call it `createItem`, and it stays when a controller is renamed. */
export const openApiDocument = (app: NestFastifyApplication) =>
  SwaggerModule.createDocument(app, new DocumentBuilder().setTitle("Fixture").setVersion("1").build(), { operationIdFactory: (_controller, method) => method });

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = await createApp(loadConfig({}), memoryDeps(), false);
  await app.init();
  writeFileSync("openapi.json", `${JSON.stringify(openApiDocument(app), null, 2)}\n`);
  await app.close();
}
