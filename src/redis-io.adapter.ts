import { IoAdapter } from '@nestjs/platform-socket.io';
import { INestApplicationContext, Logger } from '@nestjs/common';
import { ServerOptions } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import { CorsOrigins, isOriginAllowed } from './config/cors';

export interface SocketSecurityOptions {
  /** CORS allowlist shared with the HTTP server. */
  corsOrigins: CorsOrigins;
  /** Largest accepted Socket.IO message; bigger ones close the connection. */
  maxPayloadBytes: number;
}

/**
 * Backs the RFQ WebSocket gateway with a Redis Pub/Sub adapter so
 * `server.emit(...)` broadcasts reach every connected client even when
 * multiple `equator-backend` instances are running behind a load balancer.
 *
 * It also applies the CORS allowlist and payload cap to every gateway, so they
 * cannot be loosened per-gateway via `@WebSocketGateway` options.
 */
export class RedisIoAdapter extends IoAdapter {
  private readonly logger = new Logger(RedisIoAdapter.name);
  private adapterConstructor: ReturnType<typeof createAdapter>;

  constructor(
    app: INestApplicationContext,
    private readonly redisUrl: string,
    private readonly security: SocketSecurityOptions,
  ) {
    super(app);
  }

  async connectToRedis(): Promise<void> {
    const pubClient = new Redis(this.redisUrl);
    const subClient = pubClient.duplicate();

    pubClient.on('error', (err) => this.logger.error('Redis pub client error', err));
    subClient.on('error', (err) => this.logger.error('Redis sub client error', err));

    this.adapterConstructor = createAdapter(pubClient, subClient);
    this.logger.log(`Connected Socket.IO Redis adapter to ${this.redisUrl}`);
  }

  createIOServer(port: number, options?: ServerOptions) {
    const { corsOrigins, maxPayloadBytes } = this.security;
    const server = super.createIOServer(port, {
      ...options,
      cors: { origin: corsOrigins },
      maxHttpBufferSize: maxPayloadBytes,
      // The `cors` option only covers HTTP long-polling; browsers do not apply
      // CORS to the WebSocket upgrade, so check its Origin header here too.
      allowRequest: (req, callback) => {
        const allowed = isOriginAllowed(req.headers.origin, corsOrigins);
        if (!allowed) this.logger.warn(`Rejected Socket.IO origin ${req.headers.origin}`);
        callback(allowed ? null : 'Origin not allowed', allowed);
      },
    });
    server.adapter(this.adapterConstructor);
    return server;
  }
}
