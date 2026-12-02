import {
  IsString,
  IsNotEmpty,
  IsInt,
  IsOptional,
  Min,
  ValidationOptions,
  registerDecorator,
} from 'class-validator';

const DECIMAL_STRING = /^\d+(\.\d+)?$/;

/**
 * Accepts a strictly positive decimal, either as a string (preferred, e.g. "1550.0000")
 * or as a finite JS number (accepted for backward compatibility with existing clients).
 * Values are converted with Prisma.Decimal from their string form in RfqService.
 */
export function IsPositiveDecimal(validationOptions?: ValidationOptions) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isPositiveDecimal',
      target: object.constructor,
      propertyName,
      options: {
        message: `${propertyName} must be a positive decimal string (e.g. "1550.0000")`,
        ...validationOptions,
      },
      validator: {
        validate(value: unknown) {
          if (typeof value === 'number') return Number.isFinite(value) && value > 0;
          if (typeof value !== 'string' || !DECIMAL_STRING.test(value)) return false;
          return /[1-9]/.test(value);
        },
      },
    });
  };
}

export class CreateRfqDto {
  @IsString()
  @IsNotEmpty()
  importerAddress: string;

  @IsString()
  @IsNotEmpty()
  currencyPair: string;

  /** Decimal string representation of notional USD (e.g. "100000.00") */
  @IsPositiveDecimal()
  notionalUsd: string | number;

  @IsInt()
  @Min(1)
  maturityDays: number;
}

export class SubmitQuoteDto {
  @IsString()
  @IsNotEmpty()
  rfqId: string;

  @IsString()
  @IsNotEmpty()
  deskAddress: string;

  /** Decimal string representation of strike rate (e.g. "1550.0000") */
  @IsPositiveDecimal()
  strikeRate: string | number;

  /** Decimal string representation of premium percent (e.g. "1.50") */
  @IsPositiveDecimal()
  premiumPercent: string | number;

  /** Decimal string representation of desk margin USD (e.g. "15000.00") */
  @IsPositiveDecimal()
  deskMarginUsd: string | number;
}

export class AcceptQuoteDto {
  @IsString()
  @IsNotEmpty()
  rfqId: string;

  @IsString()
  @IsNotEmpty()
  quoteId: string;
}

export class EscrowCreatedDto {
  @IsString()
  @IsNotEmpty()
  rfqId: string;

  @IsString()
  @IsNotEmpty()
  quoteId: string;

  @IsString()
  @IsNotEmpty()
  contractId: string;

  @IsString()
  @IsNotEmpty()
  txHash: string;
}

export class AuthenticateDto {
  @IsString()
  @IsNotEmpty()
  walletAddress: string;

  @IsOptional()
  @IsString()
  role?: string;
}
