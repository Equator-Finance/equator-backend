import { Module } from '@nestjs/common';
import { RfqGateway } from './rfq.gateway';
import { RfqService } from './rfq.service';
import { ThrottleModule } from '../throttle/throttle.module';

@Module({
  imports: [ThrottleModule],
  providers: [RfqGateway, RfqService],
  exports: [RfqGateway, RfqService],
})
export class RfqModule {}
