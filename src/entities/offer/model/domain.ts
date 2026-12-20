import type {Host} from '@/entities/user/@x/offer';

import type {City, Location} from '@/shared/config/cities';

export type {City, Location} from '@/shared/config/cities';

export type OfferType = 'apartment' | 'room' | 'house' | 'hotel';

export interface OfferPreview {
  id: string;
  title: string;
  type: OfferType;
  price: number;
  previewImage: string;
  city: City;
  location: Location;
  isFavorite: boolean;
  isPremium: boolean;
  rating: number;
}

export type Offer = Omit<OfferPreview, 'previewImage'> & {
  description: string;
  bedrooms: number;
  goods: string[];
  host: Host;
  images: string[];
  maxAdults: number;
};

export interface Review {
  id: string;
  date: string;
  user: Host;
  comment: string;
  rating: number;
}
