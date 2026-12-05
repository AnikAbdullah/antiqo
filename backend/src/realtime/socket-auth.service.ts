import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Namespace, Socket } from 'socket.io';
import type { DefaultEventsMap } from 'socket.io';
import { Repository } from 'typeorm';
import { UserStatus } from '../common/enums/user-status.enum';
import { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { JwtPayload } from '../common/interfaces/jwt-payload.interface';
import { User } from '../users/entities/user.entity';

export interface SocketUser extends AuthUser {
  name: string;
  // Access-token expiry (ms). Events after this point are refused, so a
  // socket does not outlive the token it was opened with.
  expiresAt: number;
}

export type AuthedSocket<Extra = object> = Socket<
  DefaultEventsMap,
  DefaultEventsMap,
  DefaultEventsMap,
  { user: SocketUser } & Extra
>;

// Sockets send the access token in the handshake: `auth: { token }` (or an
// `Authorization: Bearer` header). The same checks as the HTTP JWT strategy
// apply: the user exists, is not suspended, and the token version matches.
@Injectable()
export class SocketAuthService {
  constructor(
    private readonly jwt: JwtService,
    @InjectRepository(User)
    private readonly users: Repository<User>,
  ) {}

  // Checks the token in namespace middleware, which runs before the
  // connection is accepted: the client only sees `connect` once the result
  // is on socket.data, so an event sent straight after connecting never
  // meets a socket that is still being checked. A refused socket is let
  // through without a user; the gateway tells it why (the documented
  // `error` event) and disconnects it.
  checkBeforeConnect(server: Namespace) {
    server.use((socket, next) => {
      this.authenticate(socket)
        .then((user) => {
          if (user) {
            (socket.data as { user?: SocketUser }).user = user;
          }
          next();
        })
        .catch(() => next());
    });
  }

  // The user checkBeforeConnect found, if any.
  userOf(socket: Socket): SocketUser | null {
    return (socket.data as { user?: SocketUser } | undefined)?.user ?? null;
  }

  async authenticate(socket: Socket): Promise<SocketUser | null> {
    const token = this.tokenFrom(socket);
    if (!token) {
      return null;
    }
    let payload: JwtPayload & { exp?: number };
    try {
      payload = await this.jwt.verifyAsync(token);
    } catch {
      return null;
    }
    const user = await this.users.findOne({ where: { id: payload.sub } });
    if (
      !user ||
      user.status === UserStatus.SUSPENDED ||
      payload.tv !== user.tokenVersion
    ) {
      return null;
    }
    return {
      userId: user.id,
      role: user.role,
      emailVerified: user.emailVerified,
      name: user.name,
      expiresAt: (payload.exp ?? 0) * 1000,
    };
  }

  private tokenFrom(socket: Socket): string | null {
    const auth = socket.handshake.auth as { token?: unknown } | undefined;
    if (typeof auth?.token === 'string' && auth.token) {
      return auth.token.replace(/^Bearer\s+/i, '');
    }
    const header = socket.handshake.headers.authorization;
    if (typeof header === 'string' && /^Bearer\s+/i.test(header)) {
      return header.replace(/^Bearer\s+/i, '');
    }
    return null;
  }
}

export function isExpired(socket: AuthedSocket, now = Date.now()) {
  return socket.data.user.expiresAt <= now;
}
