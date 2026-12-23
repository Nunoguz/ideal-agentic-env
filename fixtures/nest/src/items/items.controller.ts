import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { z } from "zod";
import { Answers } from "../answers.js";
import { UserId } from "../auth.js";
import { ItemsService } from "./items.service.js";

const item = z.object({ id: z.uuid(), name: z.string() });
const itemPage = z.object({ items: z.array(item), next: z.uuid().nullable() });
const newItem = z.strictObject({ name: z.string().trim().min(1).max(120) });
const pageQuery = z.object({ after: z.uuid().optional(), limit: z.coerce.number().int().min(1).max(100).default(20) });

/** Every `@Body`, `@Query` and `@Param` has a schema: without one Nest passes the raw value on and says nothing. */
@Controller("items")
export class ItemsController {
  constructor(private readonly items: ItemsService) {}

  @Get()
  @Answers(200, itemPage)
  listItems(@UserId() userId: string, @Query({ schema: pageQuery }) query: z.infer<typeof pageQuery>) {
    return this.items.list(userId, query.after, query.limit);
  }

  @Get(":id")
  @Answers(200, item)
  getItem(@UserId() userId: string, @Param("id", { schema: z.uuid() }) id: string) {
    return this.items.get(userId, id);
  }

  @Post()
  @Answers(201, item)
  createItem(@UserId() userId: string, @Body({ schema: newItem }) body: z.infer<typeof newItem>) {
    return this.items.create(userId, body.name);
  }
}
