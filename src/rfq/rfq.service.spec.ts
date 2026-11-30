import { Test, TestingModule } from '@nestjs/testing';
import { RfqService, toQuoteRecord, toRfqRecord } from './rfq.service';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@prisma/client';

describe('RfqService', () => {
  let service: RfqService;
  let prisma: any;

  const mockImporter = {
    id: 'user-importer-1',
    walletAddress: 'G_IMPORTER_111',
    role: 'IMPORTER',
    companyName: 'Importer Co',
    createdAt: new Date(),
  };

  const mockDesk = {
    id: 'user-desk-1',
    walletAddress: 'G_DESK_999',
    role: 'MARKET_MAKER',
    companyName: 'Desk MM',
    createdAt: new Date(),
  };

  const mockRfq = {
    id: 'rfq-uuid-1',
    importerId: mockImporter.id,
    importer: mockImporter,
    currencyPair: 'NGN/USD',
    notionalUsd: new Prisma.Decimal('100000.50'),
    maturityDays: 60,
    status: 'OPEN',
    createdAt: new Date('2026-01-01T00:00:00Z'),
    quotes: [],
  };

  const mockQuote = {
    id: 'quote-uuid-1',
    rfqId: mockRfq.id,
    deskId: mockDesk.id,
    desk: mockDesk,
    strikeRate: new Prisma.Decimal('1550.2500'),
    premiumPercent: new Prisma.Decimal('2.50'),
    deskMarginUsd: new Prisma.Decimal('15000.00'),
    status: 'PENDING',
    createdAt: new Date('2026-01-01T01:00:00Z'),
  };

  beforeEach(async () => {
    prisma = {
      user: {
        upsert: jest.fn(),
      },
      rfq: {
        create: jest.fn(),
        update: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
      },
      quote: {
        create: jest.fn(),
        update: jest.fn(),
        findUnique: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RfqService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<RfqService>(RfqService);
  });

  describe('Record Serializers', () => {
    it('toQuoteRecord serializes Decimal fields as strings', () => {
      const record = toQuoteRecord(mockQuote as any);
      expect(record.id).toBe('quote-uuid-1');
      expect(record.deskAddress).toBe('G_DESK_999');
      expect(record.strikeRate).toBe('1550.25');
      expect(record.premiumPercent).toBe('2.5');
      expect(record.deskMarginUsd).toBe('15000');
    });

    it('toRfqRecord serializes notionalUsd as string and includes serialized quotes', () => {
      const rfqWithQuote = { ...mockRfq, quotes: [mockQuote] };
      const record = toRfqRecord(rfqWithQuote as any);
      expect(record.id).toBe('rfq-uuid-1');
      expect(record.importerAddress).toBe('G_IMPORTER_111');
      expect(record.notionalUsd).toBe('100000.5');
      expect(record.quotes).toHaveLength(1);
      expect(record.quotes[0].strikeRate).toBe('1550.25');
    });
  });

  describe('createRfq', () => {
    it('upserts the importer and creates an RFQ with status OPEN', async () => {
      prisma.user.upsert.mockResolvedValue(mockImporter);
      prisma.rfq.create.mockResolvedValue(mockRfq);

      const payload = {
        importerAddress: 'G_IMPORTER_111',
        currencyPair: 'NGN/USD',
        notionalUsd: '100000.50',
        maturityDays: 60,
      };

      const result = await service.createRfq(payload);

      expect(prisma.user.upsert).toHaveBeenCalledWith({
        where: { walletAddress: 'G_IMPORTER_111' },
        update: {},
        create: { walletAddress: 'G_IMPORTER_111', role: 'IMPORTER' },
      });
      expect(prisma.rfq.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            importerId: mockImporter.id,
            currencyPair: 'NGN/USD',
            notionalUsd: new Prisma.Decimal('100000.50'),
            maturityDays: 60,
            status: 'OPEN',
          },
        }),
      );
      expect(result.status).toBe('OPEN');
      expect(result.notionalUsd).toBe('100000.5');
    });
  });

  describe('submitQuote', () => {
    it('throws an error if RFQ is not found', async () => {
      prisma.rfq.findUnique.mockResolvedValue(null);

      await expect(
        service.submitQuote({
          rfqId: 'non-existent',
          deskAddress: 'G_DESK_999',
          strikeRate: '1550.2500',
          premiumPercent: '2.50',
          deskMarginUsd: '15000.00',
        }),
      ).rejects.toThrow('RFQ non-existent not found');
    });

    it('creates quote with PENDING status and transitions RFQ to QUOTED', async () => {
      prisma.rfq.findUnique.mockResolvedValue(mockRfq);
      prisma.user.upsert.mockResolvedValue(mockDesk);
      prisma.quote.create.mockResolvedValue(mockQuote);
      prisma.rfq.update.mockResolvedValue({
        ...mockRfq,
        status: 'QUOTED',
        quotes: [mockQuote],
      });

      const payload = {
        rfqId: mockRfq.id,
        deskAddress: 'G_DESK_999',
        strikeRate: '1550.2500',
        premiumPercent: '2.50',
        deskMarginUsd: '15000.00',
      };

      const result = await service.submitQuote(payload);

      expect(prisma.quote.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            rfqId: mockRfq.id,
            deskId: mockDesk.id,
            strikeRate: new Prisma.Decimal('1550.2500'),
            premiumPercent: new Prisma.Decimal('2.50'),
            deskMarginUsd: new Prisma.Decimal('15000.00'),
            status: 'PENDING',
          },
        }),
      );
      expect(prisma.rfq.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: mockRfq.id },
          data: { status: 'QUOTED' },
        }),
      );
      expect(result.rfq.status).toBe('QUOTED');
      expect(result.quote.status).toBe('PENDING');
      expect(result.quote.strikeRate).toBe('1550.25');
    });
  });

  describe('acceptQuote', () => {
    it('throws if quote is not found or does not belong to RFQ', async () => {
      prisma.quote.findUnique.mockResolvedValue(null);

      await expect(service.acceptQuote('rfq-1', 'quote-1')).rejects.toThrow(
        'Quote quote-1 not found for RFQ rfq-1',
      );

      prisma.quote.findUnique.mockResolvedValue({ id: 'quote-1', rfqId: 'other-rfq' });
      await expect(service.acceptQuote('rfq-1', 'quote-1')).rejects.toThrow(
        'Quote quote-1 not found for RFQ rfq-1',
      );
    });

    it('transitions quote and RFQ to ACCEPTED', async () => {
      prisma.quote.findUnique.mockResolvedValue({ id: 'quote-uuid-1', rfqId: mockRfq.id });
      prisma.quote.update.mockResolvedValue({
        ...mockQuote,
        status: 'ACCEPTED',
      });
      prisma.rfq.update.mockResolvedValue({
        ...mockRfq,
        status: 'ACCEPTED',
        quotes: [{ ...mockQuote, status: 'ACCEPTED' }],
      });

      const result = await service.acceptQuote(mockRfq.id, 'quote-uuid-1');

      expect(prisma.quote.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'quote-uuid-1' },
          data: { status: 'ACCEPTED' },
        }),
      );
      expect(prisma.rfq.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: mockRfq.id },
          data: { status: 'ACCEPTED' },
        }),
      );
      expect(result.rfq.status).toBe('ACCEPTED');
      expect(result.acceptedQuote.status).toBe('ACCEPTED');
    });
  });

  describe('getOpenRfqs and getRfq', () => {
    it('retrieves and formats open RFQs', async () => {
      prisma.rfq.findMany.mockResolvedValue([mockRfq]);
      const list = await service.getOpenRfqs();
      expect(list).toHaveLength(1);
      expect(list[0].id).toBe(mockRfq.id);
    });

    it('retrieves single RFQ by ID or returns null', async () => {
      prisma.rfq.findUnique.mockResolvedValue(mockRfq);
      const item = await service.getRfq(mockRfq.id);
      expect(item?.id).toBe(mockRfq.id);

      prisma.rfq.findUnique.mockResolvedValue(null);
      const missing = await service.getRfq('none');
      expect(missing).toBeNull();
    });
  });
});
