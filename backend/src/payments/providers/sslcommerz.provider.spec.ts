import { ConfigService } from '@nestjs/config';
import { GatewayError, SslcommerzProvider } from './sslcommerz.provider';

function provider() {
  const values: Record<string, string> = {
    SSLCOMMERZ_STORE_ID: 'store',
    SSLCOMMERZ_STORE_PASSWORD: 'secret',
    API_URL: 'http://localhost:3000',
  };
  return new SslcommerzProvider({
    get: (key: string) => values[key],
  } as unknown as ConfigService);
}

function reply(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body)));
}

describe('SslcommerzProvider', () => {
  const realFetch = global.fetch;
  let calls: string[];

  beforeEach(() => {
    calls = [];
  });
  afterEach(() => {
    global.fetch = realFetch;
  });

  function mockFetch(body: unknown) {
    global.fetch = (url: string) => {
      calls.push(String(url));
      return reply(body);
    };
  }

  it('treats VALID as paid and reads the charged amount', async () => {
    mockFetch({
      status: 'VALID',
      tran_id: 'AQ-1-abc',
      val_id: 'v1',
      amount: '1260.00',
      currency: 'BDT',
      currency_amount: '1260.00',
      currency_type: 'BDT',
      bank_tran_id: 'b1',
      card_type: 'BKASH-BKash',
      store_passwd: 'should-not-be-kept',
    });
    const result = await provider().validate('v1');
    expect(result).toMatchObject({
      valid: true,
      tranId: 'AQ-1-abc',
      amountPaisa: 126000,
      currency: 'BDT',
      bankTranId: 'b1',
      method: 'BKASH-BKash',
    });
    expect(result.raw).not.toHaveProperty('store_passwd');
    expect(calls[0]).toContain('/validator/api/validationserverAPI.php');
    expect(calls[0]).toContain('sandbox.sslcommerz.com');
  });

  it('treats anything else as not paid', async () => {
    mockFetch({ status: 'INVALID_TRANSACTION' });
    expect((await provider().validate('fake')).valid).toBe(false);
  });

  it('raises a gateway error when the session is refused', async () => {
    mockFetch({ status: 'FAILED', failedreason: 'Store Credential Error' });
    await expect(
      provider().createSession({
        tranId: 'AQ-1-x',
        amountPaisa: 1000,
        orderId: 1,
        productName: 'Lamp',
        itemCount: 1,
        customer: {
          name: 'A',
          email: 'a@b.test',
          phone: '017',
          line1: 'Road',
          city: 'Dhaka',
          postalCode: '1000',
        },
      }),
    ).rejects.toBeInstanceOf(GatewayError);
  });

  it('accepts a refund the gateway queued', async () => {
    mockFetch({ APIConnect: 'DONE', status: 'success', refund_ref_id: 'r1' });
    const result = await provider().refund({
      bankTranId: 'b1',
      amountPaisa: 5000,
      remarks: 'Return',
      reference: 'RF-1',
    });
    expect(result).toMatchObject({ accepted: true, gatewayRefundId: 'r1' });
    expect(calls[0]).toContain('refund_amount=50.00');
  });

  it('reports a refused refund', async () => {
    mockFetch({ APIConnect: 'DONE', status: 'failed', errorReason: 'Nope' });
    const result = await provider().refund({
      bankTranId: 'b1',
      amountPaisa: 5000,
      remarks: 'Return',
      reference: 'RF-1',
    });
    expect(result).toMatchObject({ accepted: false, message: 'Nope' });
  });
});
