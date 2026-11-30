import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { io, Socket as ClientSocket } from 'socket.io-client';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('RFQ Gateway E2E Flow (Scoped WebSocket Privacy)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let port: number;

  let importerSocket: ClientSocket;
  let desk1Socket: ClientSocket;
  let desk2Socket: ClientSocket;
  let eavesdropperSocket: ClientSocket;

  const importerAddress = 'GA_IMPORTER_E2E_TEST';
  const desk1Address = 'GB_DESK_ONE_E2E_TEST';
  const desk2Address = 'GC_DESK_TWO_E2E_TEST';
  const eavesdropperAddress = 'GD_EAVESDROPPER_TEST';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));

    prisma = app.get<PrismaService>(PrismaService);

    // Clean up test users / rfqs if any exist
    try {
      await prisma.quote.deleteMany({
        where: {
          desk: {
            walletAddress: { in: [desk1Address, desk2Address] },
          },
        },
      });
      await prisma.rfq.deleteMany({
        where: {
          importer: {
            walletAddress: importerAddress,
          },
        },
      });
      await prisma.user.deleteMany({
        where: {
          walletAddress: {
            in: [importerAddress, desk1Address, desk2Address, eavesdropperAddress],
          },
        },
      });
    } catch {
      // Prisma tables may be empty
    }

    await app.listen(0);
    const address = app.getHttpServer().address();
    port = typeof address === 'string' ? 4000 : address.port;
  });

  afterAll(async () => {
    if (importerSocket?.connected) importerSocket.disconnect();
    if (desk1Socket?.connected) desk1Socket.disconnect();
    if (desk2Socket?.connected) desk2Socket.disconnect();
    if (eavesdropperSocket?.connected) eavesdropperSocket.disconnect();

    try {
      await prisma.quote.deleteMany({
        where: {
          desk: {
            walletAddress: { in: [desk1Address, desk2Address] },
          },
        },
      });
      await prisma.rfq.deleteMany({
        where: {
          importer: {
            walletAddress: importerAddress,
          },
        },
      });
      await prisma.user.deleteMany({
        where: {
          walletAddress: {
            in: [importerAddress, desk1Address, desk2Address, eavesdropperAddress],
          },
        },
      });
    } catch {
      // Clean up best effort
    }

    await app.close();
  });

  const connectClient = (walletAddress: string, role?: string): Promise<ClientSocket> => {
    return new Promise((resolve) => {
      const socket = io(`http://localhost:${port}/rfq`, {
        transports: ['websocket'],
        auth: { walletAddress, role },
      });
      socket.on('connect', () => resolve(socket));
    });
  };

  it('connects all clients and scopes rooms properly', async () => {
    importerSocket = await connectClient(importerAddress, 'IMPORTER');
    desk1Socket = await connectClient(desk1Address, 'desk');
    desk2Socket = await connectClient(desk2Address, 'desk');
    eavesdropperSocket = await connectClient(eavesdropperAddress, 'random');

    expect(importerSocket.connected).toBe(true);
    expect(desk1Socket.connected).toBe(true);
    expect(desk2Socket.connected).toBe(true);
    expect(eavesdropperSocket.connected).toBe(true);
  });

  let createdRfqId: string;
  let submittedQuoteId: string;

  it('1. Importer submits RFQ -> broadcast sent ONLY to role:desk (desk1 and desk2), not eavesdropper', async () => {
    const desk1Received: any[] = [];
    const desk2Received: any[] = [];
    const eavesdropperReceived: any[] = [];

    desk1Socket.on('rfq_broadcast', (data) => desk1Received.push(data));
    desk2Socket.on('rfq_broadcast', (data) => desk2Received.push(data));
    eavesdropperSocket.on('rfq_broadcast', (data) => eavesdropperReceived.push(data));

    const response: any = await new Promise((resolve) => {
      importerSocket.emit(
        'submit_rfq',
        {
          importerAddress,
          currencyPair: 'NGN/USD',
          notionalUsd: '75000.50',
          maturityDays: 60,
        },
        resolve,
      );
    });

    expect(response.status).toBe('SUCCESS');
    expect(response.rfq.notionalUsd).toBe('75000.5');
    createdRfqId = response.rfq.id;

    // Wait for async WS broadcast
    await new Promise((r) => setTimeout(r, 200));

    expect(desk1Received).toHaveLength(1);
    expect(desk1Received[0].id).toBe(createdRfqId);
    expect(desk2Received).toHaveLength(1);
    expect(desk2Received[0].id).toBe(createdRfqId);
    expect(eavesdropperReceived).toHaveLength(0);
  });

  it('2. Desk 1 submits quote -> sent ONLY to RFQ owner and Desk 1, NOT to competing Desk 2 or eavesdropper', async () => {
    const importerReceived: any[] = [];
    const desk1Received: any[] = [];
    const desk2Received: any[] = [];
    const eavesdropperReceived: any[] = [];

    importerSocket.on('quote_broadcast', (data) => importerReceived.push(data));
    desk1Socket.on('quote_broadcast', (data) => desk1Received.push(data));
    desk2Socket.on('quote_broadcast', (data) => desk2Received.push(data));
    eavesdropperSocket.on('quote_broadcast', (data) => eavesdropperReceived.push(data));

    const response: any = await new Promise((resolve) => {
      desk1Socket.emit(
        'submit_quote',
        {
          rfqId: createdRfqId,
          deskAddress: desk1Address,
          strikeRate: '1550.7500',
          premiumPercent: '1.75',
          deskMarginUsd: '8000.00',
        },
        resolve,
      );
    });

    expect(response.status).toBe('SUCCESS');
    submittedQuoteId = response.result.quote.id;
    expect(response.result.quote.strikeRate).toBe('1550.75');

    await new Promise((r) => setTimeout(r, 200));

    // RFQ owner and quoting desk receive the quote
    expect(importerReceived).toHaveLength(1);
    expect(importerReceived[0].quote.id).toBe(submittedQuoteId);
    expect(desk1Received).toHaveLength(1);

    // Competing desk DOES NOT receive the quote (Pricing privacy preserved!)
    expect(desk2Received).toHaveLength(0);
    expect(eavesdropperReceived).toHaveLength(0);
  });

  it('3. Importer accepts quote -> contract_matched sent ONLY to counterparties (Importer & Desk 1)', async () => {
    const importerReceived: any[] = [];
    const desk1Received: any[] = [];
    const desk2Received: any[] = [];
    const eavesdropperReceived: any[] = [];

    importerSocket.on('contract_matched', (data) => importerReceived.push(data));
    desk1Socket.on('contract_matched', (data) => desk1Received.push(data));
    desk2Socket.on('contract_matched', (data) => desk2Received.push(data));
    eavesdropperSocket.on('contract_matched', (data) => eavesdropperReceived.push(data));

    const response: any = await new Promise((resolve) => {
      importerSocket.emit(
        'accept_quote',
        {
          rfqId: createdRfqId,
          quoteId: submittedQuoteId,
        },
        resolve,
      );
    });

    expect(response.status).toBe('SUCCESS');
    expect(response.result.rfq.status).toBe('ACCEPTED');

    await new Promise((r) => setTimeout(r, 200));

    expect(importerReceived).toHaveLength(1);
    expect(desk1Received).toHaveLength(1);
    expect(desk2Received).toHaveLength(0);
    expect(eavesdropperReceived).toHaveLength(0);
  });

  it('4. Importer signals escrow_created -> relayed ONLY to the two counterparties', async () => {
    const importerReceived: any[] = [];
    const desk1Received: any[] = [];
    const desk2Received: any[] = [];

    importerSocket.on('escrow_created', (data) => importerReceived.push(data));
    desk1Socket.on('escrow_created', (data) => desk1Received.push(data));
    desk2Socket.on('escrow_created', (data) => desk2Received.push(data));

    const payload = {
      rfqId: createdRfqId,
      quoteId: submittedQuoteId,
      contractId: '998877',
      txHash: 'tx_hash_simulated_e2e',
    };

    const response: any = await new Promise((resolve) => {
      importerSocket.emit('escrow_created', payload, resolve);
    });

    expect(response.status).toBe('SUCCESS');

    await new Promise((r) => setTimeout(r, 200));

    expect(importerReceived).toHaveLength(1);
    expect(desk1Received).toHaveLength(1);
    expect(desk2Received).toHaveLength(0);
  });
});
