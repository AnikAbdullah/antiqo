import { ConsoleLogger, LogLevel } from '@nestjs/common';
import { redact, redactText } from './redact';
import { currentContext } from './request-context';

type JsonOptions = Parameters<ConsoleLogger['getJsonLogObject']>[1];

// Nest's console logger with three additions:
// - lines written while handling a request name it, and the user once the
//   token is checked. Text: `LOG [Orders] [req 5f0c…] [user 7] …`;
//   JSON: `"requestId": "5f0c…", "userId": 7`.
// - every message is passed through redact(), so passwords, tokens and
//   keys never reach the output.
// - an Error is logged as its message plus stack, never with its other
//   fields (a database error's SQL parameters, for instance).
// JSON output (one object per line) is for log collectors; see LOG_FORMAT.
export class AppLogger extends ConsoleLogger {
  protected printMessages(
    messages: unknown[],
    context?: string,
    logLevel?: LogLevel,
    writeStreamType?: 'stdout' | 'stderr',
    errorStack?: unknown,
  ): void {
    let stack = typeof errorStack === 'string' ? errorStack : undefined;
    const safe = messages.map((message) => {
      if (message instanceof Error) {
        stack ??= message.stack;
        return redactText(`${message.name}: ${message.message}`);
      }
      return redact(message);
    });
    super.printMessages(
      safe,
      context,
      logLevel,
      writeStreamType,
      stack === undefined ? errorStack : redactText(stack),
    );
  }

  protected getJsonLogObject(message: unknown, options: JsonOptions) {
    const request = currentContext();
    return {
      ...super.getJsonLogObject(message, options),
      ...(request?.requestId ? { requestId: request.requestId } : {}),
      ...(request?.userId ? { userId: request.userId } : {}),
    };
  }

  protected formatContext(context: string): string {
    const base = super.formatContext(context);
    const request = currentContext();
    if (!request) {
      return base;
    }
    const tag =
      `[req ${request.requestId}] ` +
      (request.userId ? `[user ${request.userId}] ` : '');
    return this.options.colors === false ? base + tag : base + this.dim(tag);
  }

  private dim(text: string) {
    return `\x1B[2m${text}\x1B[22m`;
  }
}

// JSON in production unless LOG_FORMAT says otherwise; readable text
// elsewhere.
export function loggerFor(config: {
  get(key: string): string | undefined;
}): AppLogger {
  const format =
    config.get('LOG_FORMAT') ??
    (config.get('NODE_ENV') === 'production' ? 'json' : 'text');
  return new AppLogger({ json: format === 'json' });
}
