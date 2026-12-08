import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { RateLimiterService, THROTTLE_REDIS } from './rate-limiter.service';
import { WsThrottlerGuard } from './ws-throttler.guard';

@Module({
  providers: [
    {
      provide: THROTTLE_REDIS,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const logger = new Logger('ThrottleRedis');
        // Fail fast instead of queueing so the limiter can fall back to memory.
        const redis = new Redis(config.get<string>('REDIS_URL', 'redis://localhost:6379'), {
          enableOfflineQueue: false,
          maxRetriesPerRequest: 1,
        });
        redis.on('error', (err) => logger.error('Redis rate-limit client error', err));
        return redis;
      },
    },
    RateLimiterService,
    WsThrottlerGuard,
  ],
  exports: [RateLimiterService, WsThrottlerGuard],
})
export class ThrottleModule {}
