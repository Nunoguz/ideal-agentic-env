import { type DynamicModule, Module } from "@nestjs/common";
import { ItemsController } from "./items.controller.js";
import { ItemsRepository, ItemsService } from "./items.service.js";

@Module({})
export class ItemsModule {
  static register(items: ItemsRepository): DynamicModule {
    // Export only what other modules may use: never the repository.
    return { module: ItemsModule, controllers: [ItemsController], providers: [ItemsService, { provide: ItemsRepository, useValue: items }], exports: [ItemsService] };
  }
}
