import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { API_PREFIX } from '../../common/api-version';
import { fromPaisa, toPaisa } from '../../common/utils/money.util';
import {
  PaymentProvider,
  RefundRequest,
  RefundResult,
  SessionRequest,
  SessionResult,
  VerifiedPayment,
} from './payment-provider.interface';

const TIMEOUT_MS = 20_000;
const VALID_STATUSES = new Set(['VALID', 'VALIDATED']);

type Json = Record<string, unknown>;

export class GatewayError extends Error {}

// SSLCommerz hosted checkout (sandbox or live, chosen by SSLCOMMERZ_SANDBOX).
// Docs: https://developer.sslcommerz.com/doc/v4/
@Injectable()
export class SslcommerzProvider implements PaymentProvider {
  readonly name = 'sslcommerz';
  private readonly logger = new Logger(SslcommerzProvider.name);
  private readonly storeId: string;
  private readonly storePassword: string;
  private readonly baseUrl: string;
  private readonly apiUrl: string;
  private readonly ipnUrl: string | null;

  constructor(config: ConfigService) {
    this.storeId = config.get<string>('SSLCOMMERZ_STORE_ID') ?? '';
    this.storePassword = config.get<string>('SSLCOMMERZ_STORE_PASSWORD') ?? '';
    const sandbox = config.get<string>('SSLCOMMERZ_SANDBOX') !== 'false';
    this.baseUrl = sandbox
      ? 'https://sandbox.sslcommerz.com'
      : 'https://securepay.sslcommerz.com';
    this.apiUrl = (
      config.get<string>('API_URL') ??
      `http://localhost:${config.get<string>('PORT') ?? 3000}`
    ).replace(/\/+$/, '');
    this.ipnUrl = config.get<string>('PAYMENT_IPN_URL') || null;
  }

  isConfigured() {
    return Boolean(this.storeId && this.storePassword);
  }

  async createSession(request: SessionRequest): Promise<SessionResult> {
    const form = new URLSearchParams({
      store_id: this.storeId,
      store_passwd: this.storePassword,
      total_amount: fromPaisa(request.amountPaisa),
      currency: 'BDT',
      tran_id: request.tranId,
      success_url: `${this.apiUrl}${API_PREFIX}/payments/sslcommerz/success`,
      fail_url: `${this.apiUrl}${API_PREFIX}/payments/sslcommerz/fail`,
      cancel_url: `${this.apiUrl}${API_PREFIX}/payments/sslcommerz/cancel`,
      cus_name: request.customer.name,
      cus_email: request.customer.email,
      cus_phone: request.customer.phone,
      cus_add1: request.customer.line1,
      cus_city: request.customer.city,
      cus_postcode: request.customer.postalCode,
      cus_country: 'Bangladesh',
      shipping_method: 'Courier',
      num_of_item: String(request.itemCount),
      ship_name: request.customer.name,
      ship_add1: request.customer.line1,
      ship_city: request.customer.city,
      ship_postcode: request.customer.postalCode,
      ship_country: 'Bangladesh',
      product_name: request.productName.slice(0, 255),
      product_category: 'Vintage',
      product_profile: 'physical-goods',
      value_a: String(request.orderId),
    });
    if (this.ipnUrl) {
      form.set('ipn_url', this.ipnUrl);
    }

    const raw = await this.request(`${this.baseUrl}/gwprocess/v4/api.php`, {
      method: 'POST',
      body: form,
    });
    const url =
      typeof raw.GatewayPageURL === 'string' ? raw.GatewayPageURL : '';
    if (raw.status !== 'SUCCESS' || !url) {
      throw new GatewayError(
        `SSLCommerz refused the session: ${String(raw.failedreason || raw.status)}`,
      );
    }
    return { gatewayUrl: url, raw: this.strip(raw) };
  }

  async validate(valId: string): Promise<VerifiedPayment> {
    const query = new URLSearchParams({
      val_id: valId,
      store_id: this.storeId,
      store_passwd: this.storePassword,
      format: 'json',
    });
    const raw = await this.request(
      `${this.baseUrl}/validator/api/validationserverAPI.php?${query}`,
    );
    return this.toVerified(raw);
  }

  async findByTranId(tranId: string): Promise<VerifiedPayment | null> {
    const query = new URLSearchParams({
      tran_id: tranId,
      store_id: this.storeId,
      store_passwd: this.storePassword,
      format: 'json',
    });
    const raw = await this.request(
      `${this.baseUrl}/validator/api/merchantTransIDvalidationAPI.php?${query}`,
    );
    const elements = Array.isArray(raw.element) ? (raw.element as Json[]) : [];
    const paid = elements.find((e) => VALID_STATUSES.has(String(e.status)));
    return paid ? this.toVerified(paid) : null;
  }

  async refund(request: RefundRequest): Promise<RefundResult> {
    const query = new URLSearchParams({
      bank_tran_id: request.bankTranId,
      refund_amount: fromPaisa(request.amountPaisa),
      refund_remarks: request.remarks.slice(0, 255),
      refe_id: request.reference,
      store_id: this.storeId,
      store_passwd: this.storePassword,
      format: 'json',
    });
    const raw = await this.request(
      `${this.baseUrl}/validator/api/merchantTransIDvalidationAPI.php?${query}`,
    );
    const status = (
      typeof raw.status === 'string' ? raw.status : ''
    ).toLowerCase();
    const connected = raw.APIConnect === 'DONE';
    return {
      accepted: connected && (status === 'success' || status === 'processing'),
      pending: status === 'processing',
      gatewayRefundId:
        typeof raw.refund_ref_id === 'string' ? raw.refund_ref_id : null,
      message:
        typeof raw.errorReason === 'string' && raw.errorReason
          ? raw.errorReason
          : connected
            ? null
            : `Gateway answered ${String(raw.APIConnect)}`,
      raw: this.strip(raw),
    };
  }

  private toVerified(raw: Json): VerifiedPayment {
    const status = typeof raw.status === 'string' ? raw.status : 'UNKNOWN';
    // currency_amount/currency_type are what the buyer was charged in;
    // amount/currency are the settlement values.
    const amount = raw.currency_amount ?? raw.amount;
    const currency = raw.currency_type ?? raw.currency;
    const str = (value: unknown) =>
      typeof value === 'string' && value ? value : null;
    return {
      valid: VALID_STATUSES.has(status),
      tranId: str(raw.tran_id),
      amountPaisa:
        typeof amount === 'string' || typeof amount === 'number'
          ? toPaisa(amount)
          : null,
      currency: str(currency),
      valId: str(raw.val_id),
      bankTranId: str(raw.bank_tran_id),
      method: str(raw.card_type),
      status,
      raw: this.strip(raw),
    };
  }

  private async request(url: string, init: RequestInit = {}): Promise<Json> {
    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.error(`SSLCommerz unreachable: ${(error as Error).message}`);
      throw new GatewayError('The payment gateway could not be reached.');
    }
    const text = await response.text();
    try {
      return JSON.parse(text) as Json;
    } catch {
      this.logger.error(
        `SSLCommerz sent a non-JSON reply (${response.status}): ${text.slice(0, 200)}`,
      );
      throw new GatewayError('The payment gateway sent an unexpected reply.');
    }
  }

  // Never keep the store password in stored gateway replies.
  private strip(raw: Json): Json {
    const copy = { ...raw };
    delete copy.store_passwd;
    return copy;
  }
}
