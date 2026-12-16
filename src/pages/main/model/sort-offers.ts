import type {OfferPreview} from '@/entities/offer';

export const SORT_VALUES = ['popular', 'price-asc', 'price-desc', 'top-rated'] as const;
export type SortValue = (typeof SORT_VALUES)[number];

export const DEFAULT_SORT_VALUE: SortValue = 'popular';

export const SORT_LABELS: Record<SortValue, string> = {
  'popular': 'Popular',
  'price-asc': 'Price: low to high',
  'price-desc': 'Price: high to low',
  'top-rated': 'Top rated first',
};

export function parseSortValue(raw: string | null): SortValue {
  if (raw === null) {
    return DEFAULT_SORT_VALUE;
  }

  for (const sortValue of SORT_VALUES) {
    if (sortValue === raw) {
      return sortValue;
    }
  }

  return DEFAULT_SORT_VALUE;
}

function compareByPriceAscending(left: OfferPreview, right: OfferPreview): number {
  return left.price - right.price;
}

function compareByPriceDescending(left: OfferPreview, right: OfferPreview): number {
  return right.price - left.price;
}

function compareByRatingDescending(left: OfferPreview, right: OfferPreview): number {
  return right.rating - left.rating;
}

export function sortOffers(offers: readonly OfferPreview[], sortValue: SortValue): OfferPreview[] {
  const sortedOffers = [...offers];

  switch (sortValue) {
    case 'price-asc': {
      sortedOffers.sort(compareByPriceAscending);
      break;
    }
    case 'price-desc': {
      sortedOffers.sort(compareByPriceDescending);
      break;
    }
    case 'top-rated': {
      sortedOffers.sort(compareByRatingDescending);
      break;
    }
    case 'popular': {
      break;
    }
  }

  return sortedOffers;
}
