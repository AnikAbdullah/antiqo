import { DataSource, FindOperator } from 'typeorm';
import { TokenCleanupService } from './token-cleanup.service';

describe('TokenCleanupService', () => {
  it('deletes tokens that expired over a day ago, of every kind', async () => {
    const cutoffs: Date[] = [];
    const affected = [2, 0, 5, 1];
    const dataSource = {
      getRepository: () => ({
        delete: ({ expiresAt }: { expiresAt: FindOperator<Date> }) => {
          cutoffs.push(expiresAt.value);
          return Promise.resolve({ affected: affected[cutoffs.length - 1] });
        },
      }),
    } as unknown as DataSource;
    const service = new TokenCleanupService(dataSource);
    jest.spyOn(service['logger'], 'log').mockImplementation(() => undefined);

    await expect(service.purgeExpired()).resolves.toEqual({
      passwordReset: 2,
      emailVerification: 0,
      refresh: 5,
      loginCode: 1,
    });
    const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
    for (const cutoff of cutoffs) {
      expect(Math.abs(cutoff.getTime() - dayAgo)).toBeLessThan(5000);
    }
  });
});
