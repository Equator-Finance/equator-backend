import { Prisma } from '@prisma/client';

/** FX rates are stored on-chain as fixed-point u128 with 4 decimal places (e.g. 1550.0000). */
export const RATE_DECIMALS = 4;

/** Stellar/Soroban USDC (SAC) amounts use 7 decimal places, matching classic asset precision. */
export const USDC_DECIMALS = 7;

/**
 * Converts a decimal FX rate string or number to an on-chain u128 fixed-point bigint (4 decimals).
 * Uses Prisma.Decimal to prevent IEEE 754 precision loss.
 */
export function rateToFixedPoint(rate: string | number | Prisma.Decimal): bigint {
  const d = new Prisma.Decimal(rate.toString());
  const factor = new Prisma.Decimal(10).pow(RATE_DECIMALS);
  return BigInt(d.mul(factor).round().toFixed(0));
}

/**
 * Converts an on-chain u128 fixed-point bigint (4 decimals) back to a decimal rate string.
 */
export function fixedPointToRate(value: bigint): string {
  const isNegative = value < 0n;
  const abs = isNegative ? -value : value;
  const divisor = 10n ** BigInt(RATE_DECIMALS);
  const integerPart = abs / divisor;
  const fractionPart = abs % divisor;
  const fractionStr = fractionPart.toString().padStart(RATE_DECIMALS, '0');
  const result = `${integerPart}.${fractionStr}`;
  return isNegative ? `-${result}` : result;
}

/**
 * Converts an on-chain 7-decimal USDC bigint amount to a decimal string.
 */
export function tokenAmountToUsd(value: bigint): string {
  const isNegative = value < 0n;
  const abs = isNegative ? -value : value;
  const divisor = 10n ** BigInt(USDC_DECIMALS);
  const integerPart = abs / divisor;
  const fractionPart = abs % divisor;
  const fractionStr = fractionPart.toString().padStart(USDC_DECIMALS, '0');
  const result = `${integerPart}.${fractionStr}`;
  return isNegative ? `-${result}` : result;
}

/**
 * Converts a USD decimal string or number to an on-chain 7-decimal token bigint amount.
 */
export function usdToTokenAmount(usd: string | number | Prisma.Decimal): bigint {
  const d = new Prisma.Decimal(usd.toString());
  const factor = new Prisma.Decimal(10).pow(USDC_DECIMALS);
  return BigInt(d.mul(factor).round().toFixed(0));
}
