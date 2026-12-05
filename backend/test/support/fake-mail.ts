import type { MailService } from '../../src/mail/mail.service';

type Mailer = Pick<MailService, keyof MailService>;

export interface SentMail {
  kind: string;
  to: string;
  token?: string;
  [key: string]: unknown;
}

// Stands in for MailService: records every email instead of queueing it, so
// a test can follow the link a user would click (verify email, reset
// password).
export class FakeMail implements Mailer {
  readonly sent: SentMail[] = [];

  sendVerificationEmail(to: string, token: string) {
    return this.record({ kind: 'verify-email', to, token });
  }

  sendPasswordResetEmail(to: string, token: string) {
    return this.record({ kind: 'password-reset', to, token });
  }

  sendWelcomeEmail(to: string, name: string) {
    return this.record({ kind: 'welcome', to, name });
  }

  sendOrderConfirmation(to: string, orderId: number, total: string) {
    return this.record({ kind: 'order-confirmation', to, orderId, total });
  }

  sendReturnUpdate(to: string, returnId: number, status: string) {
    return this.record({ kind: 'return-update', to, returnId, status });
  }

  to(email: string, kind?: string): SentMail[] {
    return this.sent.filter(
      (mail) => mail.to === email && (!kind || mail.kind === kind),
    );
  }

  // The token from the newest email of this kind to this address.
  tokenFor(email: string, kind: 'verify-email' | 'password-reset'): string {
    const token = this.to(email, kind).at(-1)?.token;
    if (!token) {
      throw new Error(`No ${kind} email was sent to ${email}.`);
    }
    return token;
  }

  private record(mail: SentMail) {
    this.sent.push(mail);
    return Promise.resolve();
  }
}
