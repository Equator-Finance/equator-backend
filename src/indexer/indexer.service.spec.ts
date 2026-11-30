import { Test, TestingModule } from '@nestjs/testing';
import { IndexerService } from './indexer.service';
import { PrismaService } from '../prisma/prisma.service';
import { SorobanService } from '../soroban/soroban.service';
import { RfqGateway } from '../rfq/rfq.gateway';
import { ContractStatus, Prisma } from '@prisma/client';

describe('IndexerService', () => {
  let service: IndexerService;
  let prisma: any;
  let soroban: any;
  let rfqGateway: any;

  beforeEach(async () => {
    prisma = {
      onChainContract: {
        upsert: jest.fn().mockResolvedValue({}),
      },
      indexerCursor: {
        findUnique: jest.fn(),
        upsert: jest.fn().mockResolvedValue({}),
      },
    };

    soroban = {
      isIndexingConfigured: true,
      getLatestLedger: jest.fn().mockResolvedValue(100500),
      getForwardEvents: jest.fn().mockResolvedValue({ latestLedger: 100500, events: [] }),
    };

    rfqGateway = {
      notifyForwardActivated: jest.fn(),
      notifyForwardSettled: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IndexerService,
        { provide: PrismaService, useValue: prisma },
        { provide: SorobanService, useValue: soroban },
        { provide: RfqGateway, useValue: rfqGateway },
      ],
    }).compile();

    service = module.get<IndexerService>(IndexerService);
  });

  describe('pollSorobanEvents configuration', () => {
    it('skips polling if indexing is not configured', async () => {
      Object.defineProperty(soroban, 'isIndexingConfigured', { value: false });
      await service.pollSorobanEvents();
      expect(soroban.getForwardEvents).not.toHaveBeenCalled();
    });

    it('polls events starting from cold start cursor (latest - 1000) when no cursor exists', async () => {
      prisma.indexerCursor.findUnique.mockResolvedValue(null);
      soroban.getLatestLedger.mockResolvedValue(5000);
      soroban.getForwardEvents.mockResolvedValue({ latestLedger: 5010, events: [] });

      await service.pollSorobanEvents();

      expect(soroban.getForwardEvents).toHaveBeenCalledWith(4000);
      expect(prisma.indexerCursor.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: { id: 'singleton', lastLedger: 5011n },
          update: { lastLedger: 5011n },
        }),
      );
    });

    it('polls events from stored cursor if available', async () => {
      prisma.indexerCursor.findUnique.mockResolvedValue({ lastLedger: 7500n });
      soroban.getForwardEvents.mockResolvedValue({ latestLedger: 7510, events: [] });

      await service.pollSorobanEvents();

      expect(soroban.getForwardEvents).toHaveBeenCalledWith(7500);
      expect(prisma.indexerCursor.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: { id: 'singleton', lastLedger: 7511n },
        }),
      );
    });
  });

  describe('applyEvent', () => {
    it('handles "activated" event, stores decimal strings in Prisma, and notifies counterparties', async () => {
      const mockEvent: any = {
        id: 'event-001',
        ledger: 12345,
        kind: 'activated',
        contractId: 42n,
        forward: {
          contract_id: 42n,
          importer: 'G_IMPORTER_A',
          market_maker: 'G_DESK_B',
          usdc_token: 'C_USDC',
          oracle_address: 'G_ORACLE',
          currency_pair: 'NGN/USD',
          notional_usd: 10000000000n, // 1000.0000000 USDC
          strike_rate: 15500000n, // 1550.0000
          settlement_rate: 0n,
          importer_margin: 1000000000n,
          market_maker_margin: 1000000000n,
          creation_timestamp: 1700000000n,
          maturity_timestamp: 1710000000n,
          payout_importer: 0n,
          payout_desk: 0n,
          status: ['active'],
          rehypothecation_enabled: false,
        },
      };

      await service.applyEvent(mockEvent);

      expect(prisma.onChainContract.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { contractId: 42n },
          create: expect.objectContaining({
            contractId: 42n,
            status: ContractStatus.ACTIVE,
            currencyPair: 'NGN/USD',
            notionalUsd: new Prisma.Decimal('1000.0000000'),
            strikeRate: new Prisma.Decimal('1550.0000'),
            settlementRate: null,
          }),
        }),
      );

      expect(rfqGateway.notifyForwardActivated).toHaveBeenCalledWith(
        expect.objectContaining({
          contractId: '42',
          importer: 'G_IMPORTER_A',
          marketMaker: 'G_DESK_B',
          currencyPair: 'NGN/USD',
          notionalUsd: '1000.0000000',
          strikeRate: '1550.0000',
        }),
      );
    });

    it('handles "settled" event, updates settlementRate, and notifies counterparties', async () => {
      const mockEvent: any = {
        id: 'event-002',
        ledger: 12399,
        kind: 'settled',
        contractId: 42n,
        forward: {
          contract_id: 42n,
          importer: 'G_IMPORTER_A',
          market_maker: 'G_DESK_B',
          usdc_token: 'C_USDC',
          oracle_address: 'G_ORACLE',
          currency_pair: 'NGN/USD',
          notional_usd: 10000000000n,
          strike_rate: 15500000n,
          settlement_rate: 16005000n, // 1600.5000
          importer_margin: 1000000000n,
          market_maker_margin: 1000000000n,
          creation_timestamp: 1700000000n,
          maturity_timestamp: 1710000000n,
          payout_importer: 1000000000n,
          payout_desk: 0n,
          status: ['settled'],
          rehypothecation_enabled: false,
        },
      };

      await service.applyEvent(mockEvent);

      expect(prisma.onChainContract.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { contractId: 42n },
          update: expect.objectContaining({
            status: ContractStatus.SETTLED,
            settlementRate: new Prisma.Decimal('1600.5000'),
          }),
        }),
      );

      expect(rfqGateway.notifyForwardSettled).toHaveBeenCalledWith(
        expect.objectContaining({
          contractId: '42',
          importer: 'G_IMPORTER_A',
          marketMaker: 'G_DESK_B',
          settlementRate: '1600.5000',
        }),
      );
    });
  });
});
