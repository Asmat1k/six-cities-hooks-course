import {useEffect, useState} from 'react';
import {NavigationType, useLocation, useNavigationType} from 'react-router';
import {ViewTransition} from 'react';
import type {ViewTransitionClassPerType} from 'react';
import type {City, OfferPreview} from '@/entities/offer';
import {OfferCardList} from '@/widgets/offer-list';
import {CityMap} from '@/shared/ui/city-map/city-map';
import {useDebouncedCallback} from '@/shared/lib/use-debounced-callback/use-debounced-callback';
import {useDebouncedValue} from '@/shared/lib/use-debounced-value/use-debounced-value';
import {useUrlState} from '@/shared/lib/use-url-state/use-url-state';
import {useMediaQuery} from '@/shared/lib/use-media-query/use-media-query';
import {usePagedList} from '@/shared/lib/use-paged-list/use-paged-list';
import {useScrollRestoration} from '@/shared/lib/use-scroll-restoration/use-scroll-restoration';
import {useRecentlyViewed} from '@/entities/offer';
import {PHONE_ONLY_QUERY} from '@/shared/lib/breakpoints';
import {OFFERS_PAGE_SIZE, SEARCH_DEBOUNCE_MS} from '@/shared/config/variant/variant';
import {selectMapPoints, selectVisibleOffers} from '../../model/main-selectors';
import {
  DEFAULT_SORT_VALUE,
  parseSortValue,
  type SortValue,
} from '../../model/sort-offers/sort-offers';
import {SortMenu} from '../sort-menu/sort-menu';
import './main.css';

const CITY_TITLE_ENTER_CLASSES: ViewTransitionClassPerType = {
  'city-forward': 'vt-city-enter-forward',
  'city-back': 'vt-city-enter-back',
  'default': 'none',
};

const CITY_TITLE_EXIT_CLASSES: ViewTransitionClassPerType = {
  'city-forward': 'vt-city-exit-forward',
  'city-back': 'vt-city-exit-back',
  'default': 'none',
};

const CITY_LIST_ENTER_CLASSES: ViewTransitionClassPerType = {
  'city-forward': 'vt-city-enter-forward',
  'city-back': 'vt-city-enter-back',
  'default': 'none',
};

const CITY_LIST_EXIT_CLASSES: ViewTransitionClassPerType = {
  'city-forward': 'vt-city-exit-forward',
  'city-back': 'vt-city-exit-back',
  'default': 'none',
};

const NO_TRANSITION_CLASSES: ViewTransitionClassPerType = {default: 'none'};

function parseSearchQuery(raw: string | null): string {
  return raw ?? '';
}

export interface MainViewDetails {
  cityName: string;
  sort: string;
  query: string;
  portionsCount: number;
}

interface MainPageProps {
  cityNames: readonly string[];
  selectedCityName: string;
  displayedCity: City;
  offers: readonly OfferPreview[];
  allOffers?: readonly OfferPreview[];
  onCityChange: (cityName: string) => void;
  restoredPortions?: number;
  restoredScrollY?: number;
  onMainViewChange?: (details: MainViewDetails) => void;
}

function RecentViewed({offers}: {offers: readonly OfferPreview[]}) {
  if (offers.length === 0) {
    return null;
  }

  return (
    <section className="recent" aria-labelledby="recent-title">
      <h2 className="recent__title" id="recent-title">Recently viewed</h2>
      <div className="recent__list">
        <OfferCardList offers={offers} />
      </div>
    </section>
  );
}

export function MainPage({
  cityNames,
  selectedCityName,
  displayedCity,
  offers,
  allOffers = offers,
  onCityChange,
  restoredPortions,
  restoredScrollY,
  onMainViewChange,
}: MainPageProps) {
  const [sortValue, setSortValue] = useUrlState<SortValue>('sort', DEFAULT_SORT_VALUE, parseSortValue);
  const [appliedQuery, setQuery] = useUrlState('q', '', parseSearchQuery);

  const [pendingText, setPendingText] = useState<string | null>(null);
  const [inputEpoch, setInputEpoch] = useState(0);
  const searchText = pendingText ?? appliedQuery;
  const searchDebounceKey = `${String(inputEpoch)}|${searchText}`;
  const debouncedSearchKey = useDebouncedValue(searchDebounceKey, SEARCH_DEBOUNCE_MS);
  const currentDebouncePrefix = `${String(inputEpoch)}|`;
  const debouncedSearchText = debouncedSearchKey.startsWith(currentDebouncePrefix)
    ? debouncedSearchKey.slice(currentDebouncePrefix.length)
    : null;
  const filterQuery =
    pendingText === null || debouncedSearchText === null ? appliedQuery : debouncedSearchText;
  const [activeOfferId, setActiveOfferId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<'list' | 'map'>('list');

  const isPhoneLayout = useMediaQuery(PHONE_ONLY_QUERY);

  const applySearch = useDebouncedCallback((text: string) => {
    setQuery(text === '' ? undefined : text, {replace: true, preventScrollReset: true});
  }, SEARCH_DEBOUNCE_MS);

  useEffect(() => {
    function handlePopState() {
      applySearch.cancel();
      setPendingText(null);
      setInputEpoch((epoch) => epoch + 1);
    }

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [applySearch]);

  const location = useLocation();
  const navigationType = useNavigationType();
  const [seenLocation, setSeenLocation] = useState(location);

  if (seenLocation !== location) {
    setSeenLocation(location);

    if (navigationType === NavigationType.Pop) {
      if (pendingText !== null) {
        setPendingText(null);
      }

      setInputEpoch((epoch) => epoch + 1);
    }
  }

  const visibleOffers = selectVisibleOffers(offers, filterQuery, sortValue);

  const mapPoints = selectMapPoints(offers);

  const listResetKey = `${displayedCity.name}|${sortValue}|${filterQuery}|${visibleOffers
    .map((offer) => offer.id)
    .join(',')}`;
  const {visibleItems, hasMore, portionsCount, observeSentinel} = usePagedList(
    visibleOffers,
    OFFERS_PAGE_SIZE,
    {
      resetKey: listResetKey,
      initialPortions: restoredPortions,
    },
  );

  useScrollRestoration(
    restoredPortions !== undefined && restoredScrollY !== undefined
      ? {portionsCount: restoredPortions, scrollY: restoredScrollY}
      : null,
    offers.length > 0 && portionsCount >= (restoredPortions ?? 1),
  );

  useEffect(() => {
    onMainViewChange?.({
      cityName: displayedCity.name,
      sort: sortValue,
      query: appliedQuery,
      portionsCount,
    });
  });

  const isMapVisible = !isPhoneLayout || mobileView === 'map';
  const isListVisible = !isPhoneLayout || mobileView === 'list';

  function handleSearchChange(event: React.ChangeEvent<HTMLInputElement>) {
    const text = event.currentTarget.value;

    setPendingText(text);
    applySearch(text);
  }

  function handleSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      applySearch.flush();
      setPendingText(null);
      setInputEpoch((epoch) => epoch + 1);
    }
  }

  function handleSearchClear() {
    applySearch.cancel();
    setPendingText(null);
    setInputEpoch((epoch) => epoch + 1);
    setQuery(undefined, {replace: true, preventScrollReset: true});
  }

  function handleSortChange(nextSortValue: SortValue) {
    setSortValue(nextSortValue);
  }

  const displayedCityName = displayedCity.name;

  const {recentIds} = useRecentlyViewed();
  const recentOffers: OfferPreview[] = [];

  for (const id of recentIds) {
    const offer = allOffers.find((candidate) => candidate.id === id);

    if (offer !== undefined) {
      recentOffers.push(offer);
    }
  }

  if (offers.length === 0) {
    return (
      <>
        <title>{`Six Cities - ${displayedCityName}`}</title>

        <main className="page__main">
          <h1 className="visually-hidden">Cities</h1>
          <nav className="cities" aria-label="Cities">
            <div className="container">
              <ul className="cities__list">
                {cityNames.map((cityName) => {
                  const isActive = cityName === selectedCityName;
                  const linkClassName = isActive ? 'cities__link cities__link--active' : 'cities__link';

                  return (
                    <li key={cityName}>
                      <button
                        type="button"
                        className={linkClassName}
                        aria-current={isActive ? 'page' : undefined}
                        onClick={() => {
                          onCityChange(cityName);
                        }}
                      >
                        {cityName}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </nav>

          <div className="container places-layout places-layout--empty">
            <section className="places places-layout__list" aria-labelledby="places-empty-title">
              <div className="empty places__empty">
                <img className="empty__image" src="/img/no-places.svg" width="160" height="160" alt="" />
                <h2 className="empty__title" id="places-empty-title">No places to stay available</h2>
                <p className="empty__text">
                  We could not find any property available at the moment in {displayedCityName}
                </p>
              </div>
              <RecentViewed offers={recentOffers} />
            </section>

            <div className="places-layout__map" aria-hidden="true">
              <div className="map-placeholder">
                <img
                  className="map-placeholder__image"
                  src="/img/map-placeholder.svg"
                  width="400"
                  height="400"
                  alt=""
                />
              </div>
            </div>
          </div>
        </main>
      </>
    );
  }

  return (
    <>
      <title>{`Six Cities - ${displayedCityName}`}</title>

      <main className="page__main">
        <h1 className="visually-hidden">Cities</h1>
        <nav className="cities" aria-label="Cities">
          <div className="container">
            <ul className="cities__list">
              {cityNames.map((cityName) => {
                const isActive = cityName === selectedCityName;
                const linkClassName = isActive ? 'cities__link cities__link--active' : 'cities__link';

                return (
                  <li key={cityName}>
                    <button
                      type="button"
                      className={linkClassName}
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => {
                        onCityChange(cityName);
                      }}
                    >
                      {cityName}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </nav>

        <div className="container places-layout">
          {isPhoneLayout ? (
            <div className="view-switch" role="radiogroup" aria-label="View">
              <input
                className="view-switch__input"
                type="radio"
                name="view"
                id="view-list"
                checked={mobileView === 'list'}
                onChange={() => {
                  setMobileView('list');
                }}
              />
              <label className="view-switch__label" htmlFor="view-list">List</label>
              <input
                className="view-switch__input"
                type="radio"
                name="view"
                id="view-map"
                checked={mobileView === 'map'}
                onChange={() => {
                  setMobileView('map');
                }}
              />
              <label className="view-switch__label" htmlFor="view-map">Map</label>
            </div>
          ) : null}

          {isMapVisible ? (
            <section className="places-layout__map" aria-label="Map">
              <CityMap
                city={displayedCity}
                points={mapPoints}
                fitPoints
                activePointId={activeOfferId}
              />
            </section>
          ) : null}

          {isListVisible ? (
            <section className="places places-layout__list">
              <div className="places__head">
                <ViewTransition
                  name="city-title"
                  key={displayedCityName}
                  enter={CITY_TITLE_ENTER_CLASSES}
                  exit={CITY_TITLE_EXIT_CLASSES}
                  update={NO_TRANSITION_CLASSES}
                >
                  <h2 className="places__title">
                    {visibleOffers.length} places to stay in {displayedCityName}
                  </h2>
                </ViewTransition>

                <div className="places__tools">
                  <label className="search">
                    <span className="visually-hidden">Search by title</span>
                    <svg className="search__icon" aria-hidden="true"><use href="#icon-search" /></svg>
                    <input
                      className="field search__input"
                      type="search"
                      placeholder="Search by title"
                      value={searchText}
                      onChange={handleSearchChange}
                      onKeyDown={handleSearchKeyDown}
                    />
                  </label>
                  {searchText !== '' ? (
                    <button
                      className="search__clear"
                      type="button"
                      aria-label="Clear search"
                      onClick={handleSearchClear}
                    >
                      <svg aria-hidden="true"><use href="#icon-close" /></svg>
                    </button>
                  ) : null}
                  <SortMenu value={sortValue} onChange={handleSortChange} />
                </div>
              </div>

              <ViewTransition
                name="city-list"
                key={displayedCityName}
                enter={CITY_LIST_ENTER_CLASSES}
                exit={CITY_LIST_EXIT_CLASSES}
                update={NO_TRANSITION_CLASSES}
              >
                <div className="places-grid">
                  <OfferCardList
                    offers={visibleItems}
                    activeOfferId={activeOfferId}
                    onActiveChange={setActiveOfferId}
                  />
                  {hasMore ? (
                    <div className="places__sentinel" ref={observeSentinel} aria-hidden="true" />
                  ) : null}
                </div>
              </ViewTransition>
              <RecentViewed offers={recentOffers} />
            </section>
          ) : null}
        </div>
      </main>
    </>
  );
}
