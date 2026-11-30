import { Module } from '@nestjs/common';
import { RelayerService } from './relayer.service';
import { RfqModule } from '../rfq/rfq.module';

@Module({
  imports: [RfqModule],
  providers: [RelayerService],
  exports: [RelayerService],
})
export class RelayerModule {}
