import { ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { WsException } from '@nestjs/websockets';
import { WsThrottlerGuard } from './ws-throttler.guard';
import { RateLimiterService } from './rate-limiter.service';
import { WsThrottleTier } from './ws-throttle.decorator';

describe('WsThrottlerGuard', () => {
  let limiter: { consume: jest.Mock };
  let reflector: { getAllAndOverride: jest.Mock };
  let guard: WsThrottlerGuard;

  const config = {
    get: jest.fn(
      (key: string, fallback: unknown) =>
        ({ WS_RATE_LIMIT_WINDOW_MS: 30000, WS_RATE_LIMIT: 50, WS_WRITE_RATE_LIMIT: 5 })[key] ??
        fallback,
    ),
  } as unknown as ConfigService;

  const contextFor = (client: any, data: unknown, tier?: WsThrottleTier) => {
    reflector.getAllAndOverride.mockReturnValue(tier);
    return {
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToWs: () => ({ getClient: () => client, getData: () => data }),
    } as unknown as ExecutionContext;
  };

  beforeEach(() => {
    limiter = { consume: jest.fn().mockResolvedValue({ allowed: true, retryAfterMs: 0 }) };
    reflector = { getAllAndOverride: jest.fn() };
    guard = new WsThrottlerGuard(
      limiter as unknown as RateLimiterService,
      reflector as unknown as Reflector,
      config,
    );
  });

  it('limits by socket only when no wallet is known, on the default tier', async () => {
    await expect(guard.canActivate(contextFor({ id: 's1' }, undefined))).resolves.toBe(true);

    expect(limiter.consume).toHaveBeenCalledTimes(1);
    expect(limiter.consume).toHaveBeenCalledWith('ws-rl:default:socket:s1', 50, 30000);
  });

  it('limits by socket, bound wallet and payload wallets on the write tier', async () => {
    const client = { id: 's2', data: { walletAddress: 'G_BOUND' } };
    const payload = { importerAddress: 'G_IMPORTER', deskAddress: 'G_BOUND', notionalUsd: 1 };

    await guard.canActivate(contextFor(client, payload, 'write'));

    const keys = limiter.consume.mock.calls.map(([key]) => key);
    expect(keys).toEqual([
      'ws-rl:write:socket:s2',
      'ws-rl:write:wallet:G_BOUND',
      'ws-rl:write:wallet:G_IMPORTER',
    ]);
    expect(limiter.consume).toHaveBeenCalledWith(expect.any(String), 5, 30000);
  });

  it('rejects with RATE_LIMITED when any key is over its limit', async () => {
    limiter.consume
      .mockResolvedValueOnce({ allowed: true, retryAfterMs: 1000 })
      .mockResolvedValueOnce({ allowed: false, retryAfterMs: 7000 });

    const ctx = contextFor({ id: 's3', data: { walletAddress: 'G_SPAM' } }, {}, 'write');
    const error = await guard.canActivate(ctx).catch((e) => e);

    expect(error).toBeInstanceOf(WsException);
    expect(error.getError()).toEqual(
      expect.objectContaining({ status: 'ERROR', code: 'RATE_LIMITED', retryAfterMs: 7000 }),
    );
  });

  it('ignores non-string wallet fields in the payload', async () => {
    await guard.canActivate(contextFor({ id: 's4' }, { importerAddress: { $ne: null } }));

    expect(limiter.consume).toHaveBeenCalledTimes(1);
  });
});
