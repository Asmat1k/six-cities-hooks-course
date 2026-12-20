import type {ViewTransitionClassPerType} from 'react';
import {NavigationType} from 'react-router';

export const ROUTE_ENTER_CLASSES: ViewTransitionClassPerType = {
  'offer-forward': 'vt-route-enter-forward',
  'offer-back': 'vt-route-enter-back',
  'default': 'none',
};

export const ROUTE_EXIT_CLASSES: ViewTransitionClassPerType = {
  'offer-forward': 'vt-route-exit-forward',
  'offer-back': 'vt-route-exit-back',
  'default': 'none',
};

export const NO_TRANSITION_CLASSES: ViewTransitionClassPerType = {'default': 'none'};

type RouteTransitionType = 'offer-forward' | 'offer-back';

function isOfferPath(pathname: string): boolean {
  return pathname.startsWith('/offer/');
}

export function readNavigationIndex(): number | null {
  if (typeof window.navigation === 'undefined') {
    return null;
  }

  return window.navigation.currentEntry?.index ?? null;
}

export function resolveRouteTransitionType(
  previousPathname: string,
  nextPathname: string,
  navigationType: NavigationType,
  previousEntryIndex: number | null,
  currentEntryIndex: number | null,
): RouteTransitionType | null {
  const touchesOffer = isOfferPath(previousPathname) || isOfferPath(nextPathname);

  if (!touchesOffer) {
    return null;
  }

  if (navigationType === NavigationType.Push || navigationType === NavigationType.Replace) {
    return 'offer-forward';
  }

  if (previousEntryIndex === null || currentEntryIndex === null) {
    return null;
  }

  if (currentEntryIndex > previousEntryIndex) {
    return 'offer-forward';
  }

  if (currentEntryIndex < previousEntryIndex) {
    return 'offer-back';
  }

  return null;
}
