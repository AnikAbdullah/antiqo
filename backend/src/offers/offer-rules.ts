import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { OfferStatus } from '../common/enums/offer-status.enum';
import { Offer } from './entities/offer.entity';
import { coded } from '../common/errors/error-codes';

export function isOfferExpired(offer: Offer, now = new Date()) {
  return !!offer.expiresAt && offer.expiresAt.getTime() < now.getTime();
}

export function assertOfferUsable(
  offer: Offer | null,
  buyerId: number,
  productId: number,
  quantity: number,
): asserts offer is Offer {
  if (!offer) {
    throw new NotFoundException('Offer not found.');
  }
  if (offer.buyerId !== buyerId) {
    throw new ForbiddenException(
      coded('NOT_OWNER', 'This offer is not yours.'),
    );
  }
  if (offer.productId !== productId) {
    throw new BadRequestException(
      coded('OFFER_WRONG_PRODUCT', 'This offer is for a different product.'),
    );
  }
  if (offer.status === OfferStatus.USED) {
    throw new BadRequestException(
      coded('OFFER_USED', 'This offer has already been used.'),
    );
  }
  // Expired by the clock or already by the sweep: the same answer.
  if (offer.status === OfferStatus.EXPIRED || isOfferExpired(offer)) {
    throw new BadRequestException(
      coded('OFFER_EXPIRED', 'This offer has expired.'),
    );
  }
  if (offer.status !== OfferStatus.ACCEPTED) {
    throw new BadRequestException(
      coded('OFFER_NOT_ACCEPTED', 'Only an accepted offer can be used.'),
    );
  }
  if (quantity > offer.quantity) {
    throw new BadRequestException(
      coded(
        'OFFER_QUANTITY_EXCEEDED',
        `This offer covers at most ${offer.quantity} unit(s).`,
      ),
    );
  }
}
