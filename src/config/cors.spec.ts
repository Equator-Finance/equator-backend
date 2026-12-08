import { DEFAULT_DEV_CORS_ORIGINS, isOriginAllowed, parseCorsOrigins } from './cors';

describe('parseCorsOrigins', () => {
  it('parses a comma-separated list, trimming whitespace and trailing slashes', () => {
    expect(parseCorsOrigins(' https://a.example/, https://b.example ,,')).toEqual([
      'https://a.example',
      'https://b.example',
    ]);
  });

  it('falls back to the local frontend when unset or empty', () => {
    expect(parseCorsOrigins(undefined)).toEqual(DEFAULT_DEV_CORS_ORIGINS);
    expect(parseCorsOrigins('  ')).toEqual(DEFAULT_DEV_CORS_ORIGINS);
  });

  it('only allows every origin when * is set explicitly', () => {
    expect(parseCorsOrigins('*')).toBe('*');
    expect(parseCorsOrigins('https://a.example,*')).toBe('*');
  });
});

describe('isOriginAllowed', () => {
  const allowed = ['https://app.example'];

  it('allows listed origins and rejects others', () => {
    expect(isOriginAllowed('https://app.example', allowed)).toBe(true);
    expect(isOriginAllowed('https://app.example/', allowed)).toBe(true);
    expect(isOriginAllowed('https://evil.example', allowed)).toBe(false);
  });

  it('allows requests without an Origin header and any origin under *', () => {
    expect(isOriginAllowed(undefined, allowed)).toBe(true);
    expect(isOriginAllowed('https://evil.example', '*')).toBe(true);
  });
});
