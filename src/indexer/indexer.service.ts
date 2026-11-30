import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ContractStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ForwardEvent, SorobanService } from '../soroban/soroban.service';
import { fixedPointToRate, tokenAmountToUsd } from '../soroban/scaling';
import { RfqGateway } from '../rfq/rfq.gateway';

const INDEXER_CURSOR_ID = 'singleton';

// On a cold start (no persisted cursor), begin scanning this many ledgers
// behind the tip rather than the full event-retention window.
const COLD_START_LEDGER_LOOKBACK = 1000;

const EVENT_KIND_TO_STATUS: Record<ForwardEvent['kind'], ContractStatus> = {
  activated: ContractStatus.ACTIVE,
  settled: ContractStatus.SETTLED,
};

@Injectable()
export class IndexerService {
  private readonly logger = new Logger(IndexerService.name);
  private isPolling = false;
  private warnedNotConfigured = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly soroban: SorobanService,
    @Optional() private readonly rfqGateway?: RfqGateway,
  ) {}

  @Cron(CronExpression.EVERY_10_SECONDS)
  async pollSorobanEvents() {
    if (!this.soroban.isIndexingConfigured) {
      if (!this.warnedNotConfigured) {
        this.logger.warn('ESCROW_CONTRACT_ID is not set — on-chain indexing disabled.');
        this.warnedNotConfigured = true;
      }
      return;
    }

    if (this.isPolling) return;
    this.isPolling = true;

    try {
      const startLedger = await this.getCursor();
      const { latestLedger, events } = await this.soroban.getForwardEvents(startLedger);

      for (const event of events) {
        await this.applyEvent(event);
      }

      await this.setCursor(latestLedger + 1);
      if (events.length > 0) {
        this.logger.log(`Indexed ${events.length} escrow event(s) up to ledger ${latestLedger}`);
      }
    } catch (error) {
      this.logger.error(
        'Failed to poll Soroban escrow events',
        error instanceof Error ? error.stack : error,
      );
    } finally {
      this.isPolling = false;
    }
  }

  async applyEvent(event: ForwardEvent) {
    const { forward } = event;
    const status = EVENT_KIND_TO_STATUS[event.kind];
    const settlementRateStr =
      forward.settlement_rate > 0n ? fixedPointToRate(forward.settlement_rate) : null;
    const strikeRateStr = fixedPointToRate(forward.strike_rate);
    const notionalUsdStr = tokenAmountToUsd(forward.notional_usd);

    await this.prisma.onChainContract.upsert({
      where: { contractId: event.contractId },
      create: {
        contractId: event.contractId,
        lastEventId: event.id,
        currencyPair: forward.currency_pair,
        notionalUsd: new Prisma.Decimal(notionalUsdStr),
        strikeRate: new Prisma.Decimal(strikeRateStr),
        settlementRate: settlementRateStr ? new Prisma.Decimal(settlementRateStr) : null,
        maturityTimestamp: new Date(Number(forward.maturity_timestamp) * 1000),
        status,
        lastIndexedBlock: BigInt(event.ledger),
      },
      update: {
        lastEventId: event.id,
        status,
        settlementRate: settlementRateStr ? new Prisma.Decimal(settlementRateStr) : null,
        lastIndexedBlock: BigInt(event.ledger),
      },
    });

    // Push notification scoped to counterparties
    if (this.rfqGateway) {
      if (event.kind === 'activated') {
        this.rfqGateway.notifyForwardActivated({
          contractId: event.contractId.toString(),
          importer: forward.importer,
          marketMaker: forward.market_maker,
          currencyPair: forward.currency_pair,
          notionalUsd: notionalUsdStr,
          strikeRate: strikeRateStr,
          maturityTimestamp: new Date(Number(forward.maturity_timestamp) * 1000).toISOString(),
        });
      } else if (event.kind === 'settled') {
        this.rfqGateway.notifyForwardSettled({
          contractId: event.contractId.toString(),
          importer: forward.importer,
          marketMaker: forward.market_maker,
          currencyPair: forward.currency_pair,
          settlementRate: settlementRateStr ?? '0.0000',
        });
      }
    }
  }

  private async getCursor(): Promise<number> {
    const cursor = await this.prisma.indexerCursor.findUnique({
      where: { id: INDEXER_CURSOR_ID },
    });
    if (cursor) return Number(cursor.lastLedger);

    const latest = await this.soroban.getLatestLedger();
    return Math.max(latest - COLD_START_LEDGER_LOOKBACK, 1);
  }

  private async setCursor(lastLedger: number): Promise<void> {
    await this.prisma.indexerCursor.upsert({
      where: { id: INDEXER_CURSOR_ID },
      create: { id: INDEXER_CURSOR_ID, lastLedger: BigInt(lastLedger) },
      update: { lastLedger: BigInt(lastLedger) },
    });
  }
}
