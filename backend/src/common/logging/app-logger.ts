import { ConsoleLogger } from '@nestjs/common';
import { currentRequestId } from './request-context';

// Nest's console logger, with the request id after the context on every line
// written while handling a request:
//   [Nest] 123  - … LOG [MailProcessor] [req 5f0c…] Email sent to …
export class AppLogger extends ConsoleLogger {
  protected formatContext(context: string): string {
    const base = super.formatContext(context);
    const requestId = currentRequestId();
    if (!requestId) {
      return base;
    }
    const tag = `[req ${requestId}] `;
    return this.options.colors === false ? base + tag : base + this.dim(tag);
  }

  private dim(text: string) {
    return `\x1B[2m${text}\x1B[22m`;
  }
}
