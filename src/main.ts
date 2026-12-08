import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisIoAdapter } from './redis-io.adapter';
import { StructuredLogger } from './logger/structured-logger.service';
import { parseCorsOrigins } from './config/cors';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
  });

  const structuredLogger = app.get(StructuredLogger);
  app.useLogger(structuredLogger);

  const config = app.get(ConfigService);
  const corsOrigins = parseCorsOrigins(config.get<string>('CORS_ORIGINS'));
  app.enableCors({ origin: corsOrigins });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
    }),
  );

  const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
  const redisIoAdapter = new RedisIoAdapter(app, redisUrl, {
    corsOrigins,
    maxPayloadBytes: config.get<number>('WS_MAX_PAYLOAD_BYTES', 16384),
  });
  await redisIoAdapter.connectToRedis();
  app.useWebSocketAdapter(redisIoAdapter);

  const port = process.env.PORT || 4000;
  await app.listen(port);
  structuredLogger.log(`🚀 Equator Backend running on port ${port}`, 'Bootstrap');
  structuredLogger.log(
    `CORS origins: ${corsOrigins === '*' ? '*' : corsOrigins.join(', ')}`,
    'Bootstrap',
  );
}
bootstrap();
