import { Prisma } from '@prisma/client';
import {
  RATE_DECIMALS,
  USDC_DECIMALS,
  rateToFixedPoint,
  fixedPointToRate,
  tokenAmountToUsd,
  usdToTokenAmount,
} from './scaling';

describe('Soroban Scaling Utilities', () => {
  describe('Constants', () => {
    it('should define RATE_DECIMALS as 4 and USDC_DECIMALS as 7', () => {
      expect(RATE_DECIMALS).toBe(4);
      expect(USDC_DECIMALS).toBe(7);
    });
  });

  describe('FX Rate Scaling (4 Decimals)', () => {
    it('should convert standard rate strings to fixed point bigint', () => {
      expect(rateToFixedPoint('1550.0000')).toBe(15500000n);
      expect(rateToFixedPoint('1550.5')).toBe(15505000n);
      expect(rateToFixedPoint('0.0001')).toBe(1n);
      expect(rateToFixedPoint('0')).toBe(0n);
    });

    it('should handle number inputs for rateToFixedPoint', () => {
      expect(rateToFixedPoint(1550.5)).toBe(15505000n);
      expect(rateToFixedPoint(0)).toBe(0n);
    });

    it('should handle Prisma.Decimal inputs for rateToFixedPoint', () => {
      const decimal = new Prisma.Decimal('1550.5678');
      expect(rateToFixedPoint(decimal)).toBe(15505678n);
    });

    it('should convert fixed point bigint back to rate string', () => {
      expect(fixedPointToRate(15500000n)).toBe('1550.0000');
      expect(fixedPointToRate(15505000n)).toBe('1550.5000');
      expect(fixedPointToRate(1n)).toBe('0.0001');
      expect(fixedPointToRate(0n)).toBe('0.0000');
    });

    it('should correctly round-trip rates without floating-point precision loss', () => {
      const rates = ['1550.0000', '1625.5500', '0.0001', '99999.9999'];
      for (const r of rates) {
        expect(fixedPointToRate(rateToFixedPoint(r))).toBe(r);
      }
    });

    it('should handle negative rates in fixedPointToRate', () => {
      expect(fixedPointToRate(-15500000n)).toBe('-1550.0000');
    });
  });

  describe('USDC Token Amount Scaling (7 Decimals)', () => {
    it('should convert USD strings to 7-decimal token amounts', () => {
      expect(usdToTokenAmount('100.0000000')).toBe(1000000000n);
      expect(usdToTokenAmount('1.0000001')).toBe(10000001n);
      expect(usdToTokenAmount('0.0000001')).toBe(1n);
      expect(usdToTokenAmount('1000000.1234567')).toBe(10000001234567n);
    });

    it('should convert 7-decimal token amounts back to USD strings', () => {
      expect(tokenAmountToUsd(1000000000n)).toBe('100.0000000');
      expect(tokenAmountToUsd(10000001n)).toBe('1.0000001');
      expect(tokenAmountToUsd(1n)).toBe('0.0000001');
      expect(tokenAmountToUsd(10000001234567n)).toBe('1000000.1234567');
      expect(tokenAmountToUsd(0n)).toBe('0.0000000');
    });

    it('should round-trip large notional amounts without losing precision', () => {
      const amounts = [
        '1000000.1234567',
        '50000000.0000000',
        '0.0000001',
        '123456789.9876543',
      ];
      for (const amt of amounts) {
        expect(tokenAmountToUsd(usdToTokenAmount(amt))).toBe(amt);
      }
    });

    it('should handle negative values in tokenAmountToUsd', () => {
      expect(tokenAmountToUsd(-1000000000n)).toBe('-100.0000000');
    });
  });
});
