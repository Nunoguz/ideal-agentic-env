import { type CanActivate, createParamDecorator, type ExecutionContext, Injectable, SetMetadata, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { FastifyRequest } from "fastify";

interface SignedIn { userId: string }
type Request = FastifyRequest & { signedIn?: SignedIn };

/** Reads the session or the token of a request. An abstract class, because an interface cannot be injected. */
export abstract class Sessions {
  abstract read(request: FastifyRequest): Promise<SignedIn | null>;
}

const PUBLIC = "public";
/** For routes that need no session. Every other route is closed. */
export const Public = () => SetMetadata(PUBLIC, true);

/** Registered with APP_GUARD, so a new controller is closed without anybody remembering it. */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly sessions: Sessions) {}

  async canActivate(context: ExecutionContext) {
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC, [context.getHandler(), context.getClass()])) return true;
    const request = context.switchToHttp().getRequest<Request>();
    const session = await this.sessions.read(request);
    if (!session) throw new UnauthorizedException();
    request.signedIn = session;
    return true;
  }
}

/** The signed-in user's id, never one from the request's body or address. */
export const UserId = createParamDecorator((_: unknown, context: ExecutionContext): string => {
  const { signedIn } = context.switchToHttp().getRequest<Request>();
  if (!signedIn) throw new UnauthorizedException(); // a public route that asks for the user
  return signedIn.userId;
});
