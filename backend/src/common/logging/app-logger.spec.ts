import { AppLogger, loggerFor } from './app-logger';
import { REDACTED } from './redact';
import {
  currentRequestId,
  runWithRequestId,
  setCurrentUser,
} from './request-context';

describe('AppLogger', () => {
  const lines: string[] = [];
  beforeEach(() => {
    lines.length = 0;
    for (const stream of [process.stdout, process.stderr]) {
      jest
        .spyOn(stream, 'write')
        .mockImplementation((chunk: string | Uint8Array) => {
          lines.push(String(chunk));
          return true;
        });
    }
  });
  afterEach(() => jest.restoreAllMocks());

  const json = () =>
    lines.map((line) => JSON.parse(line) as Record<string, unknown>);

  it('names the request, then the user once known, in text', async () => {
    const logger = new AppLogger({ colors: false });
    await runWithRequestId('req-1234abcd', async () => {
      await Promise.resolve();
      expect(currentRequestId()).toBe('req-1234abcd');
      logger.log('Checking out', 'Orders');
      setCurrentUser(7);
      logger.log('Email sent', 'MailProcessor');
    });
    logger.log('Started', 'NestApplication');
    expect(lines[0]).toContain('[Orders] [req req-1234abcd] Checking out');
    expect(lines[1]).toContain(
      '[MailProcessor] [req req-1234abcd] [user 7] Email sent',
    );
    expect(lines[2]).toContain('[NestApplication] Started');
    expect(lines[2]).not.toContain('[req ');
  });

  it('writes one JSON object per line with the request and user', () => {
    const logger = new AppLogger({ json: true });
    runWithRequestId('req-1234abcd', () => {
      setCurrentUser(7);
      logger.warn('Slow gateway', 'Payments');
    });
    logger.log('Started', 'NestApplication');
    const [inRequest, outside] = json();
    expect(inRequest).toMatchObject({
      level: 'warn',
      context: 'Payments',
      message: 'Slow gateway',
      requestId: 'req-1234abcd',
      userId: 7,
    });
    expect(outside).not.toHaveProperty('requestId');
    expect(outside).not.toHaveProperty('userId');
  });

  it('logs an error as message and stack, without its parameters', () => {
    const logger = new AppLogger({ json: true });
    const error = Object.assign(new Error('duplicate key'), {
      parameters: ['ben@example.com', '$argon2id$hash'],
    });
    logger.error(error, 'Exception');
    const [line] = json();
    expect(line).toMatchObject({
      level: 'error',
      message: 'Error: duplicate key',
      stack: error.stack,
    });
    expect(lines[0]).not.toContain('argon2');
  });

  it('redacts secrets in text and in objects', () => {
    const logger = new AppLogger({ json: true });
    logger.log('fetch failed: /validate?store_passwd=hunter2', 'SSLCommerz');
    logger.log({ email: 'ben@example.com', password: 'Password123!' });
    const [text, object] = json();
    expect(text.message).toBe(
      `fetch failed: /validate?store_passwd=${REDACTED}`,
    );
    expect(object.message).toEqual({
      email: 'ben@example.com',
      password: REDACTED,
    });
  });

  it('picks JSON in production unless LOG_FORMAT says otherwise', () => {
    const settings = (values: Record<string, string>) => ({
      get: (key: string) => values[key],
    });
    const isJson = (values: Record<string, string>) => {
      lines.length = 0;
      loggerFor(settings(values)).log('hello');
      return lines[0].startsWith('{');
    };
    expect(isJson({ NODE_ENV: 'production' })).toBe(true);
    expect(isJson({ NODE_ENV: 'development' })).toBe(false);
    expect(isJson({ NODE_ENV: 'production', LOG_FORMAT: 'text' })).toBe(false);
    expect(isJson({ LOG_FORMAT: 'json' })).toBe(true);
  });
});
