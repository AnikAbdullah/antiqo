import { HttpException } from '@nestjs/common';
import { OfferStatus } from '../common/enums/offer-status.enum';
import { Offer } from './entities/offer.entity';
import { assertOfferUsable, isOfferExpired } from './offer-rules';

const HOUR = 60 * 60 * 1000;
const offer = (change: Partial<Offer> = {}) =>
  ({
    id: 1,
    buyerId: 7,
    productId: 3,
    quantity: 2,
    status: OfferStatus.ACCEPTED,
    expiresAt: new Date(Date.now() + HOUR),
    ...change,
  }) as Offer;

// Runs a synchronous rule and names the refusal, if any.
function codeOf(work: () => void) {
  try {
    work();
  } catch (error) {
    const body = (error as HttpException).getResponse() as { code?: string };
    return `${(error as HttpException).getStatus()} ${body.code ?? ''}`.trim();
  }
  return 'ok';
}

describe('offer rules', () => {
  it('lets the buyer use an accepted, unexpired offer for up to its quantity', () => {
    expect(codeOf(() => assertOfferUsable(offer(), 7, 3, 2))).toBe('ok');
    expect(codeOf(() => assertOfferUsable(offer(), 7, 3, 1))).toBe('ok');
  });

  it.each([
    ['a missing offer', null, 7, 3, 1, '404'],
    ["someone else's offer", offer(), 8, 3, 1, '403 NOT_OWNER'],
    [
      'an offer for another product',
      offer(),
      7,
      4,
      1,
      '400 OFFER_WRONG_PRODUCT',
    ],
    [
      'a used offer',
      offer({ status: OfferStatus.USED }),
      7,
      3,
      1,
      '400 OFFER_USED',
    ],
    [
      'a pending offer',
      offer({ status: OfferStatus.PENDING }),
      7,
      3,
      1,
      '400 OFFER_NOT_ACCEPTED',
    ],
    [
      'a rejected offer',
      offer({ status: OfferStatus.REJECTED }),
      7,
      3,
      1,
      '400 OFFER_NOT_ACCEPTED',
    ],
    [
      'an expired offer',
      offer({ expiresAt: new Date(Date.now() - 1) }),
      7,
      3,
      1,
      '400 OFFER_EXPIRED',
    ],
    ['more than it covers', offer(), 7, 3, 3, '400 OFFER_QUANTITY_EXCEEDED'],
  ])('refuses %s', (_what, given, buyerId, productId, quantity, expected) => {
    expect(
      codeOf(() => assertOfferUsable(given, buyerId, productId, quantity)),
    ).toBe(expected);
  });

  it('treats an offer without a deadline as not expired', () => {
    expect(isOfferExpired(offer({ expiresAt: null }))).toBe(false);
    expect(isOfferExpired(offer(), new Date(Date.now() + 2 * HOUR))).toBe(true);
  });
});
