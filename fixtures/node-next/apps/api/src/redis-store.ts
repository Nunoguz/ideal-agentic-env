import { createClient } from "redis";
import type { CacheStore } from "./cache.ts";

/** Fails fast: a cache that is away must not make every request wait. */
export async function redisStore(url: string, onError: (error: unknown) => void): Promise<CacheStore & { close(): Promise<void> }> {
  const client = createClient({
    url,
    // Without this, commands wait in memory until Redis is back, and the requests wait with them.
    disableOfflineQueue: true,
    commandOptions: { timeout: 200 },
    socket: { connectTimeout: 2000, reconnectStrategy: (retries) => Math.min(100 * 2 ** retries, 5000) },
  });
  client.on("error", onError); // without a listener the first lost connection ends the process
  void client.connect().catch(onError); // the service also starts without its cache
  return {
    get: (key) => client.get(key),
    set: async (key, value, ttlMs) => void (await client.set(key, value, { expiration: { type: "PX", value: ttlMs } })),
    delete: async (key) => void (await client.del(key)),
    close: async () => client.destroy(),
  };
}
