import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type Redis from 'ioredis';

export const THROTTLE_REDIS = Symbol('THROTTLE_REDIS');

export interface RateLimitResult {
  allowed: boolean;
  /** Milliseconds until the current window resets. */
  retryAfterMs: number;
}

// Atomic fixed-window counter: INCR, start the window on the first hit.
const CONSUME_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
return {count, ttl}
`;

const MAX_LOCAL_KEYS = 10_000;

/**
 * Fixed-window rate limiter shared across instances through Redis. If Redis is
 * unavailable it falls back to a per-instance in-memory window rather than
 * failing open.
 */
@Injectable()
export class RateLimiterService implements OnModuleDestroy {
  private readonly logger = new Logger(RateLimiterService.name);
  private readonly local = new Map<string, { count: number; resetAt: number }>();

  constructor(@Inject(THROTTLE_REDIS) private readonly redis: Redis) {}

  async consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
    try {
      const [count, ttl] = (await this.redis.eval(CONSUME_SCRIPT, 1, key, windowMs)) as [
        number,
        number,
      ];
      return { allowed: count <= limit, retryAfterMs: ttl > 0 ? ttl : windowMs };
    } catch (error) {
      this.logger.warn(
        `Redis rate limit unavailable, using in-memory window: ${(error as Error).message}`,
      );
      return this.consumeLocal(key, limit, windowMs);
    }
  }

  private consumeLocal(key: string, limit: number, windowMs: number): RateLimitResult {
    const now = Date.now();
    if (this.local.size >= MAX_LOCAL_KEYS) {
      for (const [k, entry] of this.local) if (entry.resetAt <= now) this.local.delete(k);
    }

    let entry = this.local.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      this.local.set(key, entry);
    }
    entry.count += 1;
    return { allowed: entry.count <= limit, retryAfterMs: entry.resetAt - now };
  }

  async onModuleDestroy() {
    this.redis.disconnect();
  }
}
