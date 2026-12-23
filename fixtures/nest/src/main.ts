import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { memoryDeps } from "./memory-deps.js";

const config = loadConfig();
const app = await createApp(config, memoryDeps());
await app.listen(config.PORT, "0.0.0.0");
