import type {OfferPreview} from '@/entities/offer';
import {OfferCard} from '../offer-card/offer-card';

interface OfferCardListProps {
  offers: readonly OfferPreview[];
  variant?: 'grid' | 'row';
  activeOfferId?: string | null;
  onActiveChange?: (offerId: string | null) => void;
}

export function OfferCardList({offers, variant, activeOfferId, onActiveChange}: OfferCardListProps) {
  return (
    <>
      {offers.map((offer) => (
        <OfferCard
          key={offer.id}
          offer={offer}
          variant={variant}
          isActive={offer.id === activeOfferId}
          onActiveChange={onActiveChange}
        />
      ))}
    </>
  );
}
