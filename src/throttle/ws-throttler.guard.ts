import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { WsException } from '@nestjs/websockets';
import { Socket } from 'socket.io';
import { RateLimiterService } from './rate-limiter.service';
import { WS_THROTTLE_TIER, WsThrottleTier } from './ws-throttle.decorator';

const WALLET_FIELDS = ['importerAddress', 'deskAddress', 'walletAddress'] as const;

/**
 * Rate-limits Socket.IO events per socket and per wallet. The wallet key covers
 * both the address bound to the socket and any address named in the payload,
 * so reconnecting or spreading one wallet across sockets does not reset it.
 */
@Injectable()
export class WsThrottlerGuard implements CanActivate {
  private readonly windowMs: number;
  private readonly limits: Record<WsThrottleTier, number>;

  constructor(
    private readonly limiter: RateLimiterService,
    private readonly reflector: Reflector,
    config: ConfigService,
  ) {
    this.windowMs = config.get<number>('WS_RATE_LIMIT_WINDOW_MS', 60000);
    this.limits = {
      default: config.get<number>('WS_RATE_LIMIT', 60),
      write: config.get<number>('WS_WRITE_RATE_LIMIT', 10),
    };
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const tier =
      this.reflector.getAllAndOverride<WsThrottleTier>(WS_THROTTLE_TIER, [
        context.getHandler(),
        context.getClass(),
      ]) ?? 'default';

    const ws = context.switchToWs();
    const client = ws.getClient<Socket>();
    const keys = this.keysFor(client, ws.getData()).map((k) => `ws-rl:${tier}:${k}`);

    const results = await Promise.all(
      keys.map((key) => this.limiter.consume(key, this.limits[tier], this.windowMs)),
    );
    const blocked = results.filter((r) => !r.allowed);
    if (blocked.length === 0) return true;

    throw new WsException({
      status: 'ERROR',
      code: 'RATE_LIMITED',
      message: 'Too many requests, slow down',
      retryAfterMs: Math.max(...blocked.map((r) => r.retryAfterMs)),
    });
  }

  private keysFor(client: Socket, payload: unknown): string[] {
    const wallets = new Set<string>();
    const bound = client?.data?.walletAddress;
    if (typeof bound === 'string' && bound) wallets.add(bound);

    if (payload && typeof payload === 'object') {
      for (const field of WALLET_FIELDS) {
        const value = (payload as Record<string, unknown>)[field];
        if (typeof value === 'string' && value) wallets.add(value);
      }
    }

    return [`socket:${client.id}`, ...[...wallets].map((w) => `wallet:${w}`)];
  }
}
