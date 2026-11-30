import { Module } from '@nestjs/common';
import { IndexerService } from './indexer.service';
import { RfqModule } from '../rfq/rfq.module';

@Module({
  imports: [RfqModule],
  providers: [IndexerService],
  exports: [IndexerService],
})
export class IndexerModule {}
