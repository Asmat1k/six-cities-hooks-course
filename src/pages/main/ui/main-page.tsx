import {useEffect, useState} from 'react';
import {NavigationType, useLocation, useNavigationType} from 'react-router';
import {ViewTransition} from 'react';
import type {ViewTransitionClassPerType} from 'react';
import type {City, OfferPreview} from '@/entities/offer';
import {OfferCardList} from '@/entities/offer';
import {CityMap} from '@/shared/ui/city-map/city-map';
import {useDebouncedCallback} from '@/hooks/use-debounced-callback/use-debounced-callback';
import {useUrlState} from '@/hooks/use-url-state/use-url-state';
import {useMediaQuery} from '@/hooks/use-media-query/use-media-query';
import {usePagedList} from '@/hooks/use-paged-list/use-paged-list';
import {useScrollRestoration} from '@/hooks/use-scroll-restoration/use-scroll-restoration';
import {useRecentlyViewed} from '@/hooks/use-recently-viewed/use-recently-viewed';
import {PHONE_ONLY_QUERY} from '@/shared/lib/breakpoints';
import {OFFERS_PAGE_SIZE, SEARCH_DEBOUNCE_MS} from '@/shared/config/variant';
import {selectMapPoints, selectVisibleOffers} from '../model/main-selectors';
import {
  DEFAULT_SORT_VALUE,
  parseSortValue,
  type SortValue,
} from '../model/sort-offers';
import {SortMenu} from './sort-menu';
import './main.css';

// Главная страница (этапы 4-6). Слой app передаёт сюда выбранный город из
// Redux (selectedCityName), отображаемый город для анимации (displayedCity),
// все предложения и обработчик смены города.
//
// Источник правды для сортировки и поиска - адресная строка (H4): `sort` и
// `q` читаются только из URL, Redux хранит лишь город и список предложений.
// Ввод в поиск обновляет поле сразу, а применяется с дебаунсом (400 мс -
// параметр delay) записью с replace; Enter применяет сразу, очистка отменяет
// таймер и стирает параметр. Смена сортировки пишет с push.
//
// Анимация смены города (M3): заголовок и список обёрнуты в ViewTransition
// с ключом города; поле поиска и карта остаются снаружи, чтобы не
// перемонтироваться и не терять фокус. Карта получает ВСЕ предложения
// отображаемого города - фильтр поиска на неё не влияет.

// Классы переходов по направлениям (M3): типы city-forward / city-back
// проставляет MainRoute в слое app через addTransitionType.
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

// Снимок представления главной для памяти записей истории (H7).
// Структурный тип: хранит снимки слой app, страница только отдаёт данные.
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
  // Полный каталог для «Recently viewed» (H10): история хранит только ID,
  // а карточки собираются по всем предложениям, а не по выдаче города.
  allOffers?: readonly OfferPreview[];
  onCityChange: (cityName: string) => void;
  // Восстановление «назад» (H7): порции и прокрутка снимка записи истории.
  restoredPortions?: number;
  restoredScrollY?: number;
  // Снимок текущего представления для памяти записей истории (слой app
  // хранит их вне размонтируемой главной).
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

  // Локально живёт только ещё не применённый текст. Пока он есть, поле
  // показывает его; как только URL меняется «извне» (Back/Forward),
  // набранный текст сбрасывается - и поле снова выводится из URL. Так
  // поле восстанавливается из адреса на каждом POP-переходе, даже если q
  // в соседних записях совпадает: набранный, но не применённый текст не
  // имеет права пережить переход.
  const [pendingText, setPendingText] = useState<string | null>(null);
  const searchText = pendingText ?? appliedQuery;
  const [activeOfferId, setActiveOfferId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<'list' | 'map'>('list');

  const isPhoneLayout = useMediaQuery(PHONE_ONLY_QUERY);

  // Дебаунс поиска (H1): сработать должна последняя версия сеттера с
  // актуальными параметрами адреса - useDebouncedCallback держит свежий fn,
  // поэтому «q» дописывается в запись, где уже стоит новая сортировка.
  const applySearch = useDebouncedCallback((text: string) => {
    setQuery(text === '' ? undefined : text, {replace: true, preventScrollReset: true});
  }, SEARCH_DEBOUNCE_MS);

  // Back/Forward отменяет отложенный поиск синхронно, в самом событии, до
  // того как роутер обновит состояние: иначе таймер, доживший до нового
  // адреса, дописал бы «своё» q в чужую запись истории.
  useEffect(() => {
    function handlePopState() {
      applySearch.cancel();
      setPendingText(null);
    }

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [applySearch]);

  // M6: при скрытии главной (Activity) эффекты снимаются, а таймер
  // отложенного поиска отменяется cleanup-ом. «Недонабранный» текст не
  // должен пережить скрытие и вернуться в поле: возврат «назад» читает
  // свежий объект location, и рендер-фаза отпускает текст к URL записи -
  // без setState в эффекте.
  const location = useLocation();
  const navigationType = useNavigationType();
  const [seenLocation, setSeenLocation] = useState(location);

  if (seenLocation !== location) {
    setSeenLocation(location);

    if (navigationType === NavigationType.Pop && pendingText !== null) {
      setPendingText(null);
    }
  }

  // Выдача и точки карты - createSelector (модель страницы, этап 9):
  // наведение на карточку и правки поля поиска не пересобирают массивы,
  // а немемоизированные зависимости (запрос и сортировка из URL) меняют
  // результат только при фактическом изменении значений.
  const visibleOffers = selectVisibleOffers(offers, appliedQuery, sortValue);

  // Маркеры карты те же, пока не сменился город или список: точки
  // мемоизированы селектором, иначе каждое наведение на карточку (новый
  // рендер) пересобирало бы все маркеры. Хук H5 обновляет маркеры только
  // при смене offers - поиск и сортировка карту не трогают.
  const mapPoints = selectMapPoints(offers);

  // Порции (H7, параметр pageSize: OFFERS_PAGE_SIZE = 6). Сброс - по
  // сигнатуре города/сортировки/поиска/состава выдачи: наведение на
  // карточку и обновление флага избранного в сигнатуру не входят.
  // Результат деструктурируется: значения текут в разметку локальными
  // константами.
  const listResetKey = `${displayedCity.name}|${sortValue}|${appliedQuery}|${visibleOffers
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

  // Прокрутка возвращается одним разом - когда список готов: данные
  // на месте и порции восстановлены (H7).
  useScrollRestoration(
    restoredPortions !== undefined && restoredScrollY !== undefined
      ? {portionsCount: restoredPortions, scrollY: restoredScrollY}
      : null,
    offers.length > 0 && portionsCount >= (restoredPortions ?? 1),
  );

  // Снимок представления - слою app после каждого коммита: по нему
  // каркас пишет память записи истории (H7).
  useEffect(() => {
    onMainViewChange?.({
      cityName: displayedCity.name,
      sort: sortValue,
      query: appliedQuery,
      portionsCount,
    });
  });

  // Телефон: показывается только выбранное - карта в режиме «Список» не
  // монтируется вовсе (H12), а не прячется через CSS.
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
    }
  }

  function handleSearchClear() {
    applySearch.cancel();
    setPendingText(null);
    setQuery(undefined, {replace: true, preventScrollReset: true});
  }

  function handleSortChange(nextSortValue: SortValue) {
    // Смена сортировки - новая запись истории (push): по ней можно вернуться
    // кнопкой «назад».
    setSortValue(nextSortValue);
  }

  const displayedCityName = displayedCity.name;

  // H10: история хранит ID в порядке просмотра (новые сверху); карточки
  // берутся из полного каталога, неизвестные ID пропускаются.
  const {recentIds} = useRecentlyViewed();
  const recentOffers: OfferPreview[] = [];

  for (const id of recentIds) {
    const offer = allOffers.find((candidate) => candidate.id === id);

    if (offer !== undefined) {
      recentOffers.push(offer);
    }
  }

  // Пустой город (этап 8, markup/main-empty.html): «No places to stay
  // available», вместо карты - статичная заглушка.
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
              {/* Стабильный сосед анимируемой области: не размонтируется при
                  смене города - по ТЗ меняются центр и маркеры, не карта. */}
              <CityMap
                city={displayedCity}
                points={mapPoints}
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
                  {/* Заголовок выше считает ВСЮ выдачу города; здесь - */}
                  {/* порции H7: показана первая, дальше - по детектору. */}
                  <OfferCardList
                    offers={visibleItems}
                    activeOfferId={activeOfferId}
                    onActiveChange={setActiveOfferId}
                  />
                  {hasMore ? (
                    // Детектор подгрузки: пересечение докидывает порцию.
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
