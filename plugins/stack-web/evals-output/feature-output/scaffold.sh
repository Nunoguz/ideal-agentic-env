#!/bin/sh
# A list with all four states that keeps its filter in the address and its rows when a refresh fails.
set -e
mkdir -p src
cat > src/api.ts <<'TS'
import { z } from "zod";
export class ApiError extends Error { constructor(readonly status: number, readonly code: string) { super(code); } }
/** The only place that calls fetch. Throws ApiError; status 0 means no answer. */
export declare function api<T>(path: string, options: { schema: z.ZodType<T>; signal?: AbortSignal }): Promise<T>;
TS
echo '{ "name": "web", "private": true, "type": "module", "dependencies": { "@tanstack/react-query": "5.104.1", "react": "19.2.0", "react-router": "7.9.0", "zod": "^4.0.0" } }' > package.json
