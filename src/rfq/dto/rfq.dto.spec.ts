import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AuthenticateDto, CreateRfqDto, SubmitQuoteDto } from './rfq.dto';

async function errorsFor<T extends object>(cls: new () => T, plain: object) {
  const errors = await validate(plainToInstance(cls, plain));
  return errors.map((e) => e.property);
}

describe('RFQ DTO validation', () => {
  const validRfq = {
    importerAddress: 'G_IMPORTER',
    currencyPair: 'NGN/USD',
    notionalUsd: '100000.00',
    maturityDays: 90,
  };

  it('accepts decimal strings and (legacy) positive numbers', async () => {
    expect(await errorsFor(CreateRfqDto, validRfq)).toEqual([]);
    expect(await errorsFor(CreateRfqDto, { ...validRfq, notionalUsd: 100000 })).toEqual([]);
  });

  it.each([['-5'], ['0'], ['0.000'], ['abc'], ['1e5'], [''], [-1], [0], [Number.NaN], [null]])(
    'rejects notionalUsd=%p',
    async (notionalUsd) => {
      expect(await errorsFor(CreateRfqDto, { ...validRfq, notionalUsd })).toEqual(['notionalUsd']);
    },
  );

  it('rejects non-integer or zero maturityDays', async () => {
    expect(await errorsFor(CreateRfqDto, { ...validRfq, maturityDays: 0 })).toEqual([
      'maturityDays',
    ]);
    expect(await errorsFor(CreateRfqDto, { ...validRfq, maturityDays: 1.5 })).toEqual([
      'maturityDays',
    ]);
  });

  it('validates every decimal field on SubmitQuoteDto', async () => {
    const errors = await errorsFor(SubmitQuoteDto, {
      rfqId: 'rfq-1',
      deskAddress: 'G_DESK',
      strikeRate: '-1550',
      premiumPercent: 'x',
      deskMarginUsd: '0',
    });
    expect(errors.sort()).toEqual(['deskMarginUsd', 'premiumPercent', 'strikeRate']);
  });

  it('treats AuthenticateDto.role as optional', async () => {
    expect(await errorsFor(AuthenticateDto, { walletAddress: 'G_DESK' })).toEqual([]);
  });
});
