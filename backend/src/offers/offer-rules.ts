import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { OfferStatus } from '../common/enums/offer-status.enum';
import { Offer } from './entities/offer.entity';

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
    throw new ForbiddenException('This offer is not yours.');
  }
  if (offer.productId !== productId) {
    throw new BadRequestException('This offer is for a different product.');
  }
  if (offer.status === OfferStatus.USED) {
    throw new BadRequestException('This offer has already been used.');
  }
  if (offer.status !== OfferStatus.ACCEPTED) {
    throw new BadRequestException('Only an accepted offer can be used.');
  }
  if (isOfferExpired(offer)) {
    throw new BadRequestException('This offer has expired.');
  }
  if (quantity > offer.quantity) {
    throw new BadRequestException(
      `This offer covers at most ${offer.quantity} unit(s).`,
    );
  }
}
