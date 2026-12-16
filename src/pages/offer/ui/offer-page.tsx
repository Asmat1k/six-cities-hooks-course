import type {Offer, OfferPreview, Review} from '@/entities/offer';
import type {SectionLoadStatus} from '@/app/store';
import {OfferDetails} from './offer-details';
import './offer.css';

interface OfferPageProps {
  offer: Offer;
  reviews: Review[];
  nearbyOffers: OfferPreview[];
  reviewsStatus: SectionLoadStatus;
  nearbyStatus: SectionLoadStatus;
  onSectionRetry: () => void;
  isAuthorized: boolean;
}

export function OfferPage({
  offer,
  reviews,
  nearbyOffers,
  reviewsStatus,
  nearbyStatus,
  onSectionRetry,
  isAuthorized,
}: OfferPageProps) {
  return (
    <>
      <title>{`Six Cities - ${offer.title}`}</title>

      <OfferDetails
        offer={offer}
        reviews={reviews}
        nearbyOffers={nearbyOffers}
        reviewsStatus={reviewsStatus}
        nearbyStatus={nearbyStatus}
        onSectionRetry={onSectionRetry}
        isAuthorized={isAuthorized}
      />
    </>
  );
}
