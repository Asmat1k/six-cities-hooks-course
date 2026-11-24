import type {Offer, OfferPreview, Review} from '@/entities/offer';
import type {SectionLoadStatus} from '@/app/store';
import {OfferDetails} from './offer-details';
import './offer.css';

// Страница предложения `/offer/:id`: полный экран OfferDetails с заголовком
// вкладки по названию предложения. ID читает маршрутизатор, данные грузит
// useOfferLoader в слое app (H2); сюда они приходят через props вместе со
// статусами второстепенных запросов (соседи и отзывы могут ехать дольше).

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
