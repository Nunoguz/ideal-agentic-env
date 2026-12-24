#!/bin/sh
# A summary feature that goes through the gateway, checks the answer and works without the model.
set -e
mkdir -p src/ai
cat > src/ai/gateway.ts <<'TS'
import type { z } from "zod";
/** The only way to a model: limits, budget, masking and logging are in here. `text` is untrusted and is sent as data. */
export type Answer<T> = { ok: true; value: T } | { ok: false; reason: "refused" | "timeout" | "budget" | "invalid" };
export declare function ask<T>(call: { feature: string; instructions: string; text: string; schema: z.ZodType<T>; maxOutputTokens: number }): Promise<Answer<T>>;
TS
cat > ai-features.json <<'JSON'
{ "models": [], "features": [] }
JSON
echo '{ "name": "support", "private": true, "type": "module", "dependencies": { "zod": "^4.0.0" } }' > package.json
