import type { PaymentOutcome } from './payments.service';

const TITLES: Record<PaymentOutcome, string> = {
  paid: 'Payment successful',
  failed: 'Payment not completed',
  cancelled: 'Payment cancelled',
};

const COLORS: Record<PaymentOutcome, string> = {
  paid: '#15803d',
  failed: '#b91c1c',
  cancelled: '#92400e',
};

function escape(value: string) {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

// Shown when there is no frontend to send the buyer back to.
export function paymentResultPage(
  outcome: PaymentOutcome,
  message: string,
  orderId: number | null,
) {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${TITLES[outcome]} · Antiqo</title></head>
<body style="margin:0;font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#f4f4f7;color:#1f2937;display:flex;min-height:100vh;align-items:center;justify-content:center">
  <main style="background:#fff;padding:40px 48px;border-radius:16px;box-shadow:0 8px 30px rgba(0,0,0,.08);max-width:440px;text-align:center">
    <div style="font-size:13px;letter-spacing:3px;text-transform:uppercase;color:#6b7280">Antiqo</div>
    <h1 style="color:${COLORS[outcome]};font-size:24px;margin:16px 0">${TITLES[outcome]}</h1>
    <p style="line-height:1.5">${escape(message)}</p>
    ${orderId ? `<p style="color:#6b7280">Order #${orderId}</p>` : ''}
  </main>
</body>
</html>`;
}
