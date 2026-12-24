import { randomUUID } from "node:crypto";
import type { FastifyRequest } from "fastify";
import type { Deps } from "./app.module.js";
import { Sessions } from "./auth.js";
import { type Item, ItemsRepository } from "./items/items.service.js";

/** Only for this fixture. A service has its database and the sessions of `service-feature` here. */
export function memoryDeps(): Deps {
  const rows: Item[] = [];
  class MemoryItems extends ItemsRepository {
    override async find(ownerId: string, after: string | undefined, limit: number) {
      return rows.filter((r) => r.ownerId === ownerId).slice(after ? rows.filter((r) => r.ownerId === ownerId).findIndex((r) => r.id === after) + 1 : 0).slice(0, limit);
    }
    override async findOne(ownerId: string, id: string) {
      return rows.find((r) => r.ownerId === ownerId && r.id === id) ?? null;
    }
    override async insert(ownerId: string, name: string) {
      if (rows.some((r) => r.ownerId === ownerId && r.name === name)) return null;
      const item = { id: randomUUID(), ownerId, name };
      rows.push(item);
      return item;
    }
  }
  class MemorySessions extends Sessions {
    override async read(request: FastifyRequest) {
      const userId = /^synthetic (\w+)$/.exec(request.headers.authorization ?? "")?.[1];
      return userId ? { userId } : null;
    }
  }
  return { items: new MemoryItems(), sessions: new MemorySessions(), ping: async () => {}, close: async () => {} };
}
