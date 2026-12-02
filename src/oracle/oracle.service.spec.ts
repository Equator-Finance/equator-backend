import { ConfigService } from '@nestjs/config';
import { OracleService } from './oracle.service';

function makeService(url?: string) {
  const config = { get: jest.fn().mockReturnValue(url) } as unknown as ConfigService;
  return new OracleService(config);
}

describe('OracleService', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it('reports unconfigured and refuses to fetch without a source URL', async () => {
    const service = makeService(undefined);
    expect(service.isConfigured).toBe(false);
    await expect(service.getSpotRate('NGN/USD')).rejects.toThrow('not configured');
  });

  it('substitutes the pair into the URL and returns the rate', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ rate: 1550.5 }) });
    const service = makeService('https://rates.example/{PAIR}');
    expect(service.isConfigured).toBe(true);
    await expect(service.getSpotRate('NGN/USD')).resolves.toBe(1550.5);
    expect(fetchMock).toHaveBeenCalledWith('https://rates.example/NGN-USD');
  });

  it('throws on a non-2xx response', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 503 });
    await expect(makeService('https://r/{PAIR}').getSpotRate('NGN/USD')).rejects.toThrow('503');
  });

  it.each([[{}], [{ rate: 0 }], [{ rate: -1 }], [{ rate: 'abc' }], [{ rate: Infinity }]])(
    'rejects invalid body %p',
    async (body) => {
      fetchMock.mockResolvedValue({ ok: true, json: async () => body });
      await expect(makeService('https://r/{PAIR}').getSpotRate('NGN/USD')).rejects.toThrow(
        'invalid rate',
      );
    },
  );
});
