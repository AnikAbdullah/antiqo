import { AppLogger } from './app-logger';
import { currentRequestId, runWithRequestId } from './request-context';

describe('AppLogger', () => {
  const lines: string[] = [];
  beforeEach(() => {
    lines.length = 0;
    jest
      .spyOn(process.stdout, 'write')
      .mockImplementation((chunk: string | Uint8Array) => {
        lines.push(String(chunk));
        return true;
      });
  });
  afterEach(() => jest.restoreAllMocks());

  it('names the request on lines written while handling it', async () => {
    const logger = new AppLogger({ colors: false });
    await runWithRequestId('req-1234abcd', async () => {
      await Promise.resolve();
      expect(currentRequestId()).toBe('req-1234abcd');
      logger.log('Email sent', 'MailProcessor');
    });
    logger.log('Started', 'NestApplication');
    expect(lines[0]).toContain('[MailProcessor] [req req-1234abcd] Email sent');
    expect(lines[1]).toContain('[NestApplication] Started');
    expect(lines[1]).not.toContain('[req ');
  });
});
