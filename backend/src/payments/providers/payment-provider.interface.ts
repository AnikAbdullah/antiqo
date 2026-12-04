// What the rest of the app needs from a payment gateway. Adding another
// gateway (e.g. bKash direct) means one new class implementing this.

export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

export interface SessionRequest {
  tranId: string;
  amountPaisa: number;
  orderId: number;
  productName: string;
  itemCount: number;
  customer: {
    name: string;
    email: string;
    phone: string;
    line1: string;
    city: string;
    postalCode: string;
  };
}

export interface SessionResult {
  gatewayUrl: string;
  raw: Record<string, unknown>;
}

export interface VerifiedPayment {
  // true only when the gateway says the money was taken.
  valid: boolean;
  tranId: string | null;
  amountPaisa: number | null;
  currency: string | null;
  valId: string | null;
  bankTranId: string | null;
  method: string | null;
  status: string;
  raw: Record<string, unknown>;
}

export interface RefundRequest {
  bankTranId: string;
  amountPaisa: number;
  remarks: string;
  reference: string;
}

export interface RefundResult {
  accepted: boolean;
  pending: boolean;
  gatewayRefundId: string | null;
  message: string | null;
  raw: Record<string, unknown>;
}

export interface PaymentProvider {
  readonly name: string;
  isConfigured(): boolean;
  createSession(request: SessionRequest): Promise<SessionResult>;
  // Server-to-server check of a payment the browser says succeeded.
  validate(valId: string): Promise<VerifiedPayment>;
  // Looks a transaction up by our own id (used before expiring an order).
  findByTranId(tranId: string): Promise<VerifiedPayment | null>;
  refund(request: RefundRequest): Promise<RefundResult>;
}
