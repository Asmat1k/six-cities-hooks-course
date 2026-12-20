import type {Page} from '@playwright/test';

import {
  DEFAULT_CITY_NAME,
  getFavoriteOffers,
  getNearbyOffers,
  getOfferById,
  getOffers,
} from '../../src/mocks/offers/offers';
import {getReviewsByOfferId} from '../../src/mocks/reviews';
import {MOCK_AUTH_INFO} from '../../src/mocks/auth';

const API_PATTERN = '**/six-cities/**';

export interface FixtureOptions {
  authorized?: boolean;
}

interface PostedReview {
  id: string;
  date: string;
  user: {name: string; avatarUrl: string; isPro: boolean};
  comment: string;
  rating: number;
}

export function installSixCitiesFixtures(page: Page, options: FixtureOptions = {}): Promise<unknown> {
  const authorized = options.authorized ?? false;

  const favoriteIds = new Set(
    authorized ? getFavoriteOffers().map((offer) => offer.id) : [],
  );

  const extraReviews = new Map<string, PostedReview[]>();

  const toPreview = (id: string) => {
    const preview = getOffers().find((offer) => offer.id === id);
    return preview === undefined ? null : {...preview, isFavorite: favoriteIds.has(id)};
  };

  const previewsWithFavorites = () =>
    getOffers().map((offer) => ({...offer, isFavorite: favoriteIds.has(offer.id)}));

  return page.route(API_PATTERN, async (route) => {
    const request = route.request();
    const method = request.method();
    const path = new URL(request.url()).pathname.replace(/^.*\/six-cities/, '');
    const sessionOk = authorized || request.headers()['x-token'] === MOCK_AUTH_INFO.token;
    const json = (status: number, body: unknown) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});

    if (method === 'GET' && path === '/offers') {
      return json(200, sessionOk ? previewsWithFavorites() : getOffers().map((offer) => ({...offer, isFavorite: false})));
    }

    const offerMatch = /^\/offers\/([^/]+)$/.exec(path);
    if (method === 'GET' && offerMatch !== null) {
      const offer = getOfferById(offerMatch[1]);
      if (offer === undefined) {
        return json(404, {errorType: 'COMMON_ERROR', message: `Offer with id ${offerMatch[1]} not found.`, details: []});
      }

      return json(200, {...offer, isFavorite: favoriteIds.has(offer.id)});
    }

    const nearbyMatch = /^\/offers\/([^/]+)\/nearby$/.exec(path);
    if (method === 'GET' && nearbyMatch !== null) {
      if (getOfferById(nearbyMatch[1]) === undefined) {
        return json(404, {errorType: 'COMMON_ERROR', message: 'Offer not found.', details: []});
      }

      return json(200, getNearbyOffers(nearbyMatch[1]).map((offer) => ({...offer, isFavorite: favoriteIds.has(offer.id)})));
    }

    const commentsMatch = /^\/comments\/([^/]+)$/.exec(path);
    if (commentsMatch !== null) {
      const offerId = commentsMatch[1];
      if (getOfferById(offerId) === undefined) {
        return json(404, {errorType: 'COMMON_ERROR', message: 'Offer not found.', details: []});
      }

      if (method === 'GET') {
        return json(200, [...getReviewsByOfferId(offerId), ...(extraReviews.get(offerId) ?? [])]);
      }

      if (!sessionOk) {
        return json(401, {errorType: 'COMMON_ERROR', message: 'Header Token is not correct.', details: []});
      }

      const payload = request.postDataJSON() as {comment: string; rating: number};
      const trimmed = payload.comment.trim();

      if (trimmed.length < 50 || trimmed.length > 300 || payload.rating < 1 || payload.rating > 5) {
        return json(400, {
          errorType: 'VALIDATION_ERROR',
          message: 'Validation error',
          details: [{property: 'comment', value: payload.comment, messages: ['Comment must be 50-300 characters long']}],
        });
      }

      const review: PostedReview = {
        id: `posted-${String(Date.now())}`,
        date: new Date().toISOString(),
        user: {name: MOCK_AUTH_INFO.name, avatarUrl: MOCK_AUTH_INFO.avatarUrl, isPro: MOCK_AUTH_INFO.isPro},
        comment: payload.comment,
        rating: payload.rating,
      };

      extraReviews.set(offerId, [...(extraReviews.get(offerId) ?? []), review]);

      return json(201, review);
    }

    if (path === '/login') {
      if (method === 'GET') {
        return sessionOk
          ? json(200, MOCK_AUTH_INFO)
          : json(401, {errorType: 'COMMON_ERROR', message: 'Header Token is not correct.', details: []});
      }

      const payload = request.postDataJSON() as {email: string; password: string};

      if (!/[A-Za-z]/.test(payload.password) || !/\d/.test(payload.password)) {
        return json(400, {
          errorType: 'VALIDATION_ERROR',
          message: 'Validation error',
          details: [{property: 'password', value: payload.password, messages: ['Password must contain a letter and a digit']}],
        });
      }

      return json(200, {...MOCK_AUTH_INFO, email: payload.email, token: MOCK_AUTH_INFO.token});
    }

    if (method === 'DELETE' && path === '/logout') {
      return route.fulfill({status: 204, body: ''});
    }

    if (method === 'GET' && path === '/favorite') {
      if (!sessionOk) {
        return json(401, {errorType: 'COMMON_ERROR', message: 'Header Token is not correct.', details: []});
      }

      return json(200, [...favoriteIds].map((id) => toPreview(id)).filter((offer) => offer !== null));
    }

    const favoriteMatch = /^\/favorite\/([^/]+)\/([01])$/.exec(path);
    if (method === 'POST' && favoriteMatch !== null) {
      if (!sessionOk) {
        return json(401, {errorType: 'COMMON_ERROR', message: 'Header Token is not correct.', details: []});
      }

      const [, offerId, status] = favoriteMatch;
      const full = getOfferById(offerId);
      if (full === undefined) {
        return json(404, {errorType: 'COMMON_ERROR', message: 'Offer not found.', details: []});
      }

      if (status === '1' && favoriteIds.has(offerId)) {
        return json(409, {errorType: 'COMMON_ERROR', message: 'Offer is already in favorites.', details: []});
      }

      if (status === '0' && !favoriteIds.has(offerId)) {
        return json(404, {errorType: 'COMMON_ERROR', message: 'Offer is not in favorites.', details: []});
      }

      if (status === '1') {
        favoriteIds.add(offerId);
      } else {
        favoriteIds.delete(offerId);
      }

      const preview = toPreview(offerId);

      return json(status === '1' ? 201 : 200, preview === null ? full : {...full, previewImage: preview.previewImage});
    }

    return json(404, {errorType: 'COMMON_ERROR', message: `No route for ${path}`, details: []});
  });
}

export async function seedDemoSession(page: Page): Promise<void> {
  await page.addInitScript((token: string) => {
    window.localStorage.setItem('six-cities-token', token);
  }, MOCK_AUTH_INFO.token);
}

export const FIXTURE_DEFAULT_CITY = DEFAULT_CITY_NAME;
