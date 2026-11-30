import {
  IsString,
  IsNotEmpty,
  IsNumber,
  IsPositive,
  IsInt,
  Min,
  Matches,
} from 'class-validator';

export class CreateRfqDto {
  @IsString()
  @IsNotEmpty()
  importerAddress: string;

  @IsString()
  @IsNotEmpty()
  currencyPair: string;

  /** Decimal string representation of notional USD (e.g. "100000.00") */
  @IsNotEmpty()
  @Matches(/^-?\d+(\.\d+)?$/, {
    message: 'notionalUsd must be a valid decimal string representation',
  })
  notionalUsd: string;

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
  @IsNotEmpty()
  @Matches(/^-?\d+(\.\d+)?$/, {
    message: 'strikeRate must be a valid decimal string representation',
  })
  strikeRate: string;

  /** Decimal string representation of premium percent (e.g. "1.50") */
  @IsNotEmpty()
  @Matches(/^-?\d+(\.\d+)?$/, {
    message: 'premiumPercent must be a valid decimal string representation',
  })
  premiumPercent: string;

  /** Decimal string representation of desk margin USD (e.g. "15000.00") */
  @IsNotEmpty()
  @Matches(/^-?\d+(\.\d+)?$/, {
    message: 'deskMarginUsd must be a valid decimal string representation',
  })
  deskMarginUsd: string;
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

  @IsString()
  role?: string;
}
