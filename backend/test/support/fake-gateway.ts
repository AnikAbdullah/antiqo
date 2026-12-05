import type {
  PaymentProvider,
  RefundRequest,
  RefundResult,
  SessionRequest,
  SessionResult,
  VerifiedPayment,
} from '../../src/payments/providers/payment-provider.interface';
import { GatewayError } from '../../src/payments/providers/sslcommerz.provider';

interface Charge {
  tranId: string;
  amountPaisa: number;
  currency: string;
  valId: string;
  bankTranId: string;
}

// An in-memory payment gateway behind the same PaymentProvider interface as
// SSLCommerz. A test plays the buyer on the gateway's page with pay(), which
// returns the form fields the gateway would post back to our success URL;
// validate() then answers server-to-server like the real validation API.
export class FakeGateway implements PaymentProvider {
  readonly name = 'test-gateway';
  configured = true;
  // When set, lookups by tran_id fail as if the gateway were down.
  lookupFails = false;
  // When set, the gateway refuses refunds.
  refuseRefunds = false;

  readonly sessions: SessionRequest[] = [];
  readonly refunds: RefundRequest[] = [];
  private readonly charges = new Map<string, Charge>();
  private sequence = 0;

  isConfigured() {
    return this.configured;
  }

  createSession(request: SessionRequest): Promise<SessionResult> {
    this.sessions.push(request);
    return Promise.resolve({
      gatewayUrl: `https://gateway.test/pay/${request.tranId}`,
      raw: { status: 'SUCCESS' },
    });
  }

  session(tranId: string): SessionRequest {
    const found = this.sessions.find((s) => s.tranId === tranId);
    if (!found) {
      throw new Error(`No gateway session for ${tranId}.`);
    }
    return found;
  }

  // The buyer pays. By default exactly what the session asked for; a test
  // can make the gateway report another amount or currency.
  pay(
    tranId: string,
    actual: { amountPaisa?: number; currency?: string } = {},
  ): Record<string, string> {
    const session = this.session(tranId);
    const n = ++this.sequence;
    const charge: Charge = {
      tranId,
      amountPaisa: actual.amountPaisa ?? session.amountPaisa,
      currency: actual.currency ?? 'BDT',
      valId: `VAL-${n}`,
      bankTranId: `BANK-${n}`,
    };
    this.charges.set(charge.valId, charge);
    return {
      tran_id: tranId,
      val_id: charge.valId,
      status: 'VALID',
      amount: (charge.amountPaisa / 100).toFixed(2),
      currency: charge.currency,
    };
  }

  validate(valId: string): Promise<VerifiedPayment> {
    const charge = this.charges.get(valId);
    return Promise.resolve(
      charge
        ? verified(charge)
        : {
            valid: false,
            tranId: null,
            amountPaisa: null,
            currency: null,
            valId: null,
            bankTranId: null,
            method: null,
            status: 'INVALID_TRANSACTION',
            raw: {},
          },
    );
  }

  findByTranId(tranId: string): Promise<VerifiedPayment | null> {
    if (this.lookupFails) {
      return Promise.reject(new GatewayError('The gateway is not answering.'));
    }
    const charge = [...this.charges.values()].find((c) => c.tranId === tranId);
    return Promise.resolve(charge ? verified(charge) : null);
  }

  refund(request: RefundRequest): Promise<RefundResult> {
    this.refunds.push(request);
    if (this.refuseRefunds) {
      return Promise.resolve({
        accepted: false,
        pending: false,
        gatewayRefundId: null,
        message: 'Refund refused by the bank',
        raw: { status: 'failed' },
      });
    }
    return Promise.resolve({
      accepted: true,
      pending: false,
      gatewayRefundId: `GW-REFUND-${++this.sequence}`,
      message: null,
      raw: { status: 'success' },
    });
  }
}

function verified(charge: Charge): VerifiedPayment {
  return {
    valid: true,
    tranId: charge.tranId,
    amountPaisa: charge.amountPaisa,
    currency: charge.currency,
    valId: charge.valId,
    bankTranId: charge.bankTranId,
    method: 'TEST-CARD',
    status: 'VALID',
    raw: { status: 'VALID' },
  };
}
