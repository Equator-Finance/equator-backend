import { RateLimiterService } from './rate-limiter.service';

describe('RateLimiterService', () => {
  it('allows hits up to the limit using the Redis counter', async () => {
    const redis: any = { eval: jest.fn(), disconnect: jest.fn() };
    const limiter = new RateLimiterService(redis);

    redis.eval.mockResolvedValueOnce([3, 4000]);
    await expect(limiter.consume('k', 3, 5000)).resolves.toEqual({
      allowed: true,
      retryAfterMs: 4000,
    });

    redis.eval.mockResolvedValueOnce([4, 3500]);
    await expect(limiter.consume('k', 3, 5000)).resolves.toEqual({
      allowed: false,
      retryAfterMs: 3500,
    });
    expect(redis.eval).toHaveBeenCalledWith(expect.any(String), 1, 'k', 5000);
  });

  it('falls back to an in-memory window when Redis fails', async () => {
    const redis: any = { eval: jest.fn().mockRejectedValue(new Error('down')) };
    const limiter = new RateLimiterService(redis);

    expect((await limiter.consume('k', 2, 60000)).allowed).toBe(true);
    expect((await limiter.consume('k', 2, 60000)).allowed).toBe(true);
    const third = await limiter.consume('k', 2, 60000);
    expect(third.allowed).toBe(false);
    expect(third.retryAfterMs).toBeGreaterThan(0);

    // Separate keys have separate budgets
    expect((await limiter.consume('other', 2, 60000)).allowed).toBe(true);
  });

  it('starts a new in-memory window once the previous one expires', async () => {
    jest.useFakeTimers();
    try {
      const redis: any = { eval: jest.fn().mockRejectedValue(new Error('down')) };
      const limiter = new RateLimiterService(redis);

      await limiter.consume('k', 1, 1000);
      expect((await limiter.consume('k', 1, 1000)).allowed).toBe(false);

      jest.advanceTimersByTime(1001);
      expect((await limiter.consume('k', 1, 1000)).allowed).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });
});
