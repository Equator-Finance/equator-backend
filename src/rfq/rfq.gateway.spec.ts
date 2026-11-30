import { Test, TestingModule } from '@nestjs/testing';
import { RfqGateway } from './rfq.gateway';
import { RfqService } from './rfq.service';

describe('RfqGateway', () => {
  let gateway: RfqGateway;
  let rfqService: jest.Mocked<RfqService>;
  let mockServer: any;

  beforeEach(async () => {
    const mockRfqService = {
      createRfq: jest.fn(),
      submitQuote: jest.fn(),
      acceptQuote: jest.fn(),
      getOpenRfqs: jest.fn(),
      getRfq: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RfqGateway,
        { provide: RfqService, useValue: mockRfqService },
      ],
    }).compile();

    gateway = module.get<RfqGateway>(RfqGateway);
    rfqService = module.get(RfqService);

    // Mock socket.io server with chained .to() support
    const toRooms: string[] = [];
    const serverTo = jest.fn().mockImplementation((room: string) => {
      toRooms.push(room);
      return {
        to: serverTo,
        emit: jest.fn(),
      };
    });

    mockServer = {
      to: serverTo,
      emit: jest.fn(),
    };
    gateway.server = mockServer;
  });

  describe('handleConnection & authenticate', () => {
    it('joins wallet and role:desk rooms on handshake query/auth', () => {
      const mockSocket: any = {
        id: 'socket-1',
        handshake: {
          auth: { walletAddress: 'G_DESK_123', role: 'MARKET_MAKER' },
          query: {},
        },
        join: jest.fn(),
      };

      gateway.handleConnection(mockSocket);

      expect(mockSocket.join).toHaveBeenCalledWith('wallet:G_DESK_123');
      expect(mockSocket.join).toHaveBeenCalledWith('role:desk');
    });

    it('joins wallet room only for importers', () => {
      const mockSocket: any = {
        id: 'socket-2',
        handshake: {
          auth: {},
          query: { walletAddress: 'G_IMPORTER_ABC', role: 'IMPORTER' },
        },
        join: jest.fn(),
      };

      gateway.handleConnection(mockSocket);

      expect(mockSocket.join).toHaveBeenCalledWith('wallet:G_IMPORTER_ABC');
      expect(mockSocket.join).not.toHaveBeenCalledWith('role:desk');
    });

    it('handles explicit authenticate message', () => {
      const mockSocket: any = {
        id: 'socket-3',
        join: jest.fn(),
      };

      const res = gateway.handleAuthenticate(mockSocket, {
        walletAddress: 'G_DESK_XYZ',
        role: 'desk',
      });

      expect(mockSocket.join).toHaveBeenCalledWith('wallet:G_DESK_XYZ');
      expect(mockSocket.join).toHaveBeenCalledWith('role:desk');
      expect(res.status).toBe('SUCCESS');
    });
  });

  describe('handleSubmitRfq', () => {
    it('scopes rfq_broadcast ONLY to role:desk', async () => {
      const mockSocket: any = {
        id: 'socket-importer',
        join: jest.fn(),
      };

      const createdRfq: any = {
        id: 'rfq-1',
        importerAddress: 'G_IMPORTER_1',
        currencyPair: 'NGN/USD',
        notionalUsd: '50000',
        maturityDays: 30,
        status: 'OPEN',
        createdAt: new Date(),
        quotes: [],
      };
      rfqService.createRfq.mockResolvedValue(createdRfq);

      const emitSpy = jest.fn();
      mockServer.to.mockReturnValue({ emit: emitSpy });

      const response = await gateway.handleSubmitRfq(mockSocket, {
        importerAddress: 'G_IMPORTER_1',
        currencyPair: 'NGN/USD',
        notionalUsd: '50000',
        maturityDays: 30,
      });

      expect(mockSocket.join).toHaveBeenCalledWith('wallet:G_IMPORTER_1');
      expect(mockServer.to).toHaveBeenCalledWith('role:desk');
      expect(emitSpy).toHaveBeenCalledWith('rfq_broadcast', createdRfq);
      expect(response.status).toBe('SUCCESS');
    });
  });

  describe('handleSubmitQuote', () => {
    it('scopes quote_broadcast ONLY to RFQ owner and quoting desk', async () => {
      const mockSocket: any = {
        id: 'socket-desk',
        join: jest.fn(),
      };

      const quoteResult: any = {
        rfq: {
          id: 'rfq-1',
          importerAddress: 'G_IMPORTER_1',
          status: 'QUOTED',
        },
        quote: {
          id: 'quote-1',
          deskAddress: 'G_DESK_1',
          strikeRate: '1550.0000',
        },
      };
      rfqService.submitQuote.mockResolvedValue(quoteResult);

      const emitSpy = jest.fn();
      const secondTo = jest.fn().mockReturnValue({ emit: emitSpy });
      mockServer.to.mockReturnValue({ to: secondTo });

      const response = await gateway.handleSubmitQuote(mockSocket, {
        rfqId: 'rfq-1',
        deskAddress: 'G_DESK_1',
        strikeRate: '1550.0000',
        premiumPercent: '2.00',
        deskMarginUsd: '5000.00',
      });

      expect(mockSocket.join).toHaveBeenCalledWith('wallet:G_DESK_1');
      expect(mockSocket.join).toHaveBeenCalledWith('role:desk');
      expect(mockServer.to).toHaveBeenCalledWith('wallet:G_IMPORTER_1');
      expect(secondTo).toHaveBeenCalledWith('wallet:G_DESK_1');
      expect(emitSpy).toHaveBeenCalledWith('quote_broadcast', quoteResult);
      expect(response.status).toBe('SUCCESS');
    });
  });

  describe('handleAcceptQuote', () => {
    it('scopes contract_matched ONLY to the two counterparties', async () => {
      const mockSocket: any = { id: 'socket-importer' };
      const matchResult: any = {
        rfq: {
          id: 'rfq-1',
          importerAddress: 'G_IMPORTER_1',
          status: 'ACCEPTED',
        },
        acceptedQuote: {
          id: 'quote-1',
          deskAddress: 'G_DESK_1',
          status: 'ACCEPTED',
        },
      };
      rfqService.acceptQuote.mockResolvedValue(matchResult);

      const emitSpy = jest.fn();
      const secondTo = jest.fn().mockReturnValue({ emit: emitSpy });
      mockServer.to.mockReturnValue({ to: secondTo });

      const response = await gateway.handleAcceptQuote(mockSocket, {
        rfqId: 'rfq-1',
        quoteId: 'quote-1',
      });

      expect(mockServer.to).toHaveBeenCalledWith('wallet:G_IMPORTER_1');
      expect(secondTo).toHaveBeenCalledWith('wallet:G_DESK_1');
      expect(emitSpy).toHaveBeenCalledWith('contract_matched', matchResult);
      expect(response.status).toBe('SUCCESS');
    });
  });

  describe('handleEscrowCreated', () => {
    it('scopes escrow_created to counterparties when RFQ is resolved', async () => {
      const rfq: any = {
        id: 'rfq-1',
        importerAddress: 'G_IMPORTER_1',
        quotes: [{ id: 'quote-1', deskAddress: 'G_DESK_1' }],
      };
      rfqService.getRfq.mockResolvedValue(rfq);

      const emitSpy = jest.fn();
      const secondTo = jest.fn().mockReturnValue({ emit: emitSpy });
      mockServer.to.mockReturnValue({ to: secondTo });

      await gateway.handleEscrowCreated({
        rfqId: 'rfq-1',
        quoteId: 'quote-1',
        contractId: '12345',
        txHash: 'tx_hash_1',
      });

      expect(mockServer.to).toHaveBeenCalledWith('wallet:G_IMPORTER_1');
      expect(secondTo).toHaveBeenCalledWith('wallet:G_DESK_1');
      expect(emitSpy).toHaveBeenCalledWith('escrow_created', expect.any(Object));
    });
  });

  describe('Push Notifications', () => {
    it('notifyForwardActivated emits forward_activated to both counterparties', () => {
      const emitSpy = jest.fn();
      const secondTo = jest.fn().mockReturnValue({ emit: emitSpy });
      mockServer.to.mockReturnValue({ to: secondTo });

      const payload = {
        contractId: '101',
        importer: 'G_IMPORTER_1',
        marketMaker: 'G_DESK_1',
        currencyPair: 'NGN/USD',
        notionalUsd: '10000.0000000',
        strikeRate: '1550.0000',
        maturityTimestamp: '2026-06-01T00:00:00.000Z',
      };

      gateway.notifyForwardActivated(payload);

      expect(mockServer.to).toHaveBeenCalledWith('wallet:G_IMPORTER_1');
      expect(secondTo).toHaveBeenCalledWith('wallet:G_DESK_1');
      expect(emitSpy).toHaveBeenCalledWith('forward_activated', payload);
    });

    it('notifyForwardSettled emits forward_settled to both counterparties', () => {
      const emitSpy = jest.fn();
      const secondTo = jest.fn().mockReturnValue({ emit: emitSpy });
      mockServer.to.mockReturnValue({ to: secondTo });

      const payload = {
        contractId: '101',
        importer: 'G_IMPORTER_1',
        marketMaker: 'G_DESK_1',
        currencyPair: 'NGN/USD',
        settlementRate: '1560.5000',
      };

      gateway.notifyForwardSettled(payload);

      expect(mockServer.to).toHaveBeenCalledWith('wallet:G_IMPORTER_1');
      expect(secondTo).toHaveBeenCalledWith('wallet:G_DESK_1');
      expect(emitSpy).toHaveBeenCalledWith('forward_settled', payload);
    });
  });
});
