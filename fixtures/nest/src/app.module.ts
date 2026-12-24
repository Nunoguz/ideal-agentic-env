import { Controller, type DynamicModule, Get, Inject, Module, ServiceUnavailableException } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { Answers } from "./answers.js";
import { Public, SessionGuard, Sessions } from "./auth.js";
import { ItemsModule } from "./items/items.module.js";
import type { ItemsRepository } from "./items/items.service.js";

/** What the service needs from outside. A test passes its own. */
export interface Deps {
  sessions: Sessions;
  items: ItemsRepository;
  /** One cheap query against each dependency. */
  ping(): Promise<void>;
  close(): Promise<void>;
}
const DEPS = "DEPS";

@Public()
@Controller("health")
class HealthController {
  constructor(@Inject(DEPS) private readonly deps: Deps) {}

  @Get("live")
  @Answers(200)
  live() {
    return { status: "ok" };
  }

  @Get("ready")
  @Answers(200)
  async ready() {
    await this.deps.ping().catch(() => { throw new ServiceUnavailableException(); });
    return { status: "ok" };
  }
}

@Module({})
export class AppModule {
  constructor(@Inject(DEPS) private readonly deps: Deps) {}

  static register(deps: Deps): DynamicModule {
    return {
      module: AppModule,
      imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]), ItemsModule.register(deps.items)],
      controllers: [HealthController],
      providers: [
        { provide: DEPS, useValue: deps },
        { provide: Sessions, useValue: deps.sessions },
        // In this order: first the rate limit, then the session.
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: SessionGuard },
      ],
    };
  }

  /** After the last request has been answered. */
  onApplicationShutdown() {
    return this.deps.close();
  }
}
