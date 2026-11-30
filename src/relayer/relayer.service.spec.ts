import { Test, TestingModule } from '@nestjs/testing';
import { RelayerService } from './relayer.service';
import { PrismaService } from '../prisma/prisma.service';
import { SorobanService } from '../soroban/soroban.service';
import { OracleService } from '../oracle/oracle.service';
import { RfqGateway } from '../rfq/rfq.gateway';
import { ContractStatus, Prisma } from '@prisma/client';

describe('RelayerService', () => {
  let service: RelayerService;
  let prisma: any;
  let soroban: any;
  let oracle: any;

  beforeEach(async () => {
    prisma = {
      onChainContract: {
        findMany: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
      },
    };

    soroban = {
      isSettlementConfigured: true,
      settleForward: jest.fn().mockResolvedValue('tx_hash_12345'),
    };

    oracle = {
      isConfigured: true,
      getSpotRate: jest.fn().mockResolvedValue(1555.5),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RelayerService,
        { provide: PrismaService, useValue: prisma },
        { provide: SorobanService, useValue: soroban },
        { provide: OracleService, useValue: oracle },
        { provide: RfqGateway, useValue: {} },
      ],
    }).compile();

    service = module.get<RelayerService>(RelayerService);
  });

  describe('checkMaturingContracts skip logic', () => {
    it('skips execution if settlement is not configured on Soroban', async () => {
      Object.defineProperty(soroban, 'isSettlementConfigured', { value: false });
      await service.checkMaturingContracts();
      expect(prisma.onChainContract.findMany).not.toHaveBeenCalled();
    });

    it('skips execution if oracle is not configured', async () => {
      Object.defineProperty(oracle, 'isConfigured', { value: false });
      await service.checkMaturingContracts();
      expect(prisma.onChainContract.findMany).not.toHaveBeenCalled();
    });
  });

  describe('settleContract execution', () => {
    it('fetches spot rate, converts to fixed point, submits tx, and marks SETTLED with Prisma.Decimal', async () => {
      const contractId = 88n;
      const currencyPair = 'NGN/USD';

      await service.settleContract(contractId, currencyPair);

      expect(oracle.getSpotRate).toHaveBeenCalledWith('NGN/USD');
      // 1555.5 * 10^4 = 15555000n
      expect(soroban.settleForward).toHaveBeenCalledWith(88n, 15555000n);
      expect(prisma.onChainContract.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { contractId: 88n },
          data: {
            status: ContractStatus.SETTLED,
            settlementRate: new Prisma.Decimal('1555.5'),
          },
        }),
      );
    });

    it('handles settlement errors gracefully without crashing', async () => {
      soroban.settleForward.mockRejectedValue(new Error('RPC submission failed'));

      await expect(service.settleContract(99n, 'NGN/USD')).resolves.not.toThrow();
      expect(prisma.onChainContract.update).not.toHaveBeenCalled();
    });
  });

  describe('checkMaturingContracts loop', () => {
    it('queries for matured contracts and settles each one', async () => {
      const maturedContracts = [
        { contractId: 1n, currencyPair: 'NGN/USD' },
        { contractId: 2n, currencyPair: 'ARS/USD' },
      ];
      prisma.onChainContract.findMany.mockResolvedValue(maturedContracts);

      await service.checkMaturingContracts();

      expect(oracle.getSpotRate).toHaveBeenCalledWith('NGN/USD');
      expect(oracle.getSpotRate).toHaveBeenCalledWith('ARS/USD');
      expect(soroban.settleForward).toHaveBeenCalledTimes(2);
      expect(prisma.onChainContract.update).toHaveBeenCalledTimes(2);
    });
  });
});
