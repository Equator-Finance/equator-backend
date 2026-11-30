import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from './prisma/prisma.module';
import { SorobanModule } from './soroban/soroban.module';
import { OracleModule } from './oracle/oracle.module';
import { RfqModule } from './rfq/rfq.module';
import { IndexerModule } from './indexer/indexer.module';
import { RelayerModule } from './relayer/relayer.module';
import { LoggerModule } from './logger/logger.module';
import { envValidationSchema } from './config/env.validation';
import { CorrelationIdMiddleware } from './logger/correlation-id.middleware';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: envValidationSchema,
      validationOptions: {
        abortEarly: false,
      },
    }),
    ScheduleModule.forRoot(),
    LoggerModule,
    PrismaModule,
    SorobanModule,
    OracleModule,
    RfqModule,
    IndexerModule,
    RelayerModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(CorrelationIdMiddleware).forRoutes('*');
  }
}
