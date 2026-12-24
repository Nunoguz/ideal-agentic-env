import { Injectable } from "@nestjs/common";
import { DomainError } from "../problem.js";

export interface Item { id: string; ownerId: string; name: string }

/** Data access. Every method takes the owner, so no query can forget the check. */
export abstract class ItemsRepository {
  abstract find(ownerId: string, after: string | undefined, limit: number): Promise<Item[]>;
  abstract findOne(ownerId: string, id: string): Promise<Item | null>;
  /** Null when the owner already has an item with this name (a unique constraint, not a query before the insert). */
  abstract insert(ownerId: string, name: string): Promise<Item | null>;
}

@Injectable()
export class ItemsService {
  constructor(private readonly items: ItemsRepository) {}

  async list(ownerId: string, after: string | undefined, limit: number) {
    const found = await this.items.find(ownerId, after, limit + 1);
    const items = found.slice(0, limit);
    return { items, next: found.length > limit ? items.at(-1)!.id : null };
  }

  async get(ownerId: string, id: string) {
    const item = await this.items.findOne(ownerId, id);
    if (!item) throw new DomainError(404, "item-not-found"); // also for somebody else's item
    return item;
  }

  async create(ownerId: string, name: string) {
    const item = await this.items.insert(ownerId, name);
    if (!item) throw new DomainError(409, "item-exists");
    return item;
  }
}
