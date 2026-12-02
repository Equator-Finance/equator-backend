import { Injectable, LoggerService } from '@nestjs/common';
import pino, { Logger as PinoLogger } from 'pino';

export interface LogContext {
  reqId?: string;
  socketId?: string;
  walletAddress?: string;
  contractId?: string;
  [key: string]: any;
}

// Singleton scope: main.ts resolves this with app.get(), which throws for
// TRANSIENT providers, and app.useLogger() needs one shared instance anyway.
@Injectable()
export class StructuredLogger implements LoggerService {
  private pinoLogger: PinoLogger;
  private contextName?: string;
  private metadata: LogContext = {};

  constructor() {
    const isProduction = process.env.NODE_ENV === 'production';
    this.pinoLogger = pino({
      level: process.env.LOG_LEVEL || (isProduction ? 'info' : 'debug'),
      transport: !isProduction
        ? {
            target: 'pino-pretty',
            options: {
              colorize: true,
              singleLine: true,
            },
          }
        : undefined,
      formatters: {
        level: (label) => ({ level: label }),
      },
      timestamp: pino.stdTimeFunctions.isoTime,
    });
  }

  setContext(context: string) {
    this.contextName = context;
  }

  setMetadata(metadata: LogContext) {
    this.metadata = { ...this.metadata, ...metadata };
  }

  private formatMessage(message: any, context?: string, meta?: LogContext) {
    const ctx = context || this.contextName;
    return {
      ...(typeof message === 'object' ? message : { msg: message }),
      context: ctx,
      ...this.metadata,
      ...meta,
    };
  }

  log(message: any, context?: string, meta?: LogContext) {
    this.pinoLogger.info(this.formatMessage(message, context, meta));
  }

  error(message: any, trace?: string, context?: string, meta?: LogContext) {
    this.pinoLogger.error({
      ...this.formatMessage(message, context, meta),
      err: trace,
    });
  }

  warn(message: any, context?: string, meta?: LogContext) {
    this.pinoLogger.warn(this.formatMessage(message, context, meta));
  }

  debug(message: any, context?: string, meta?: LogContext) {
    this.pinoLogger.debug(this.formatMessage(message, context, meta));
  }

  verbose(message: any, context?: string, meta?: LogContext) {
    this.pinoLogger.trace(this.formatMessage(message, context, meta));
  }
}
