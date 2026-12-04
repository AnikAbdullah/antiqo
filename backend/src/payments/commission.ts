import { fromPaisa, toPaisa } from '../common/utils/money.util';

// The platform keeps a flat share of the items total; the delivery fee is
// not part of the seller's earnings.
export function splitEarnings(itemsTotal: string, percent: number) {
  const items = toPaisa(itemsTotal);
  const commission = Math.round((items * percent) / 100);
  return {
    commission: fromPaisa(commission),
    sellerEarnings: fromPaisa(items - commission),
  };
}
