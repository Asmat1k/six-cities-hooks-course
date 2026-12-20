import {useEffect, useMemo, useRef, useState, type RefObject} from 'react';
import type {YMap, YMapMarker} from '@yandex/ymaps3-types';
import {loadYandexMapsApi, type YandexMapsApi} from './load-yandex-maps';

export type YandexMapStatus = 'no-key' | 'loading' | 'ready' | 'error';

export interface YandexMapLocation {
  latitude: number;
  longitude: number;
  zoom: number;
}

export interface YandexMapCity {
  location: YandexMapLocation;
}

export interface YandexMapPoint {
  id: string;
  location: YandexMapLocation;
}

export type LngLat = [number, number];

type MapLocationRequest = {center: LngLat; zoom: number} | {bounds: [LngLat, LngLat]};

function toLngLat(location: YandexMapLocation): LngLat {
  return [location.longitude, location.latitude];
}

function getMapLocation(city: YandexMapCity, points: readonly YandexMapPoint[]): MapLocationRequest {
  if (points.length > 0) {
    const latitudes = points.map(({location}) => location.latitude);
    const longitudes = points.map(({location}) => location.longitude);
    const west = Math.min(...longitudes);
    const east = Math.max(...longitudes);
    const north = Math.max(...latitudes);
    const south = Math.min(...latitudes);

    if (west !== east || north !== south) {
      return {bounds: [[west, north], [east, south]]};
    }

    return {center: [west, north], zoom: points[0].location.zoom};
  }

  return {center: toLngLat(city.location), zoom: city.location.zoom};
}

function readYandexMapsApiKeyValue(): string {
  return import.meta.env.VITE_YANDEX_MAPS_KEY ?? '';
}

export function useYandexMap(
  containerRef: RefObject<HTMLElement | null>,
  city: YandexMapCity,
  offers: readonly YandexMapPoint[],
  activeOfferId: string | null,
  fitPoints = false,
): YandexMapStatus {
  const [status, setStatus] = useState<YandexMapStatus>(() =>
    readYandexMapsApiKeyValue() === '' ? 'no-key' : 'loading',
  );

  const [mapVersion, setMapVersion] = useState(0);

  const points = fitPoints ? offers : null;
  const location = useMemo(() => getMapLocation(city, points ?? []), [city, points]);
  const locationRef = useRef(location);

  useEffect(() => {
    locationRef.current = location;
  });

  const mapRef = useRef<YMap | null>(null);
  const markersRef = useRef<YMapMarker[]>([]);
  const markerElementsRef = useRef(new Map<string, HTMLElement>());
  const apiRef = useRef<YandexMapsApi | null>(null);

  const appliedLocationRef = useRef<MapLocationRequest | null>(null);

  useEffect(() => {
    const apiEnvironment = readYandexMapsApiKeyValue();

    if (apiEnvironment === '') {
      return undefined;
    }

    let cancelled = false;

    loadYandexMapsApi(apiEnvironment).then(
      (api) => {
        if (cancelled) {
          return;
        }

        const container = containerRef.current;

        if (container === null) {
          setStatus('error');
          return;
        }

        const initialRequest = locationRef.current;
        const padding = parseFloat(getComputedStyle(container).getPropertyValue('--active-pin-height'));
        const map = new api.YMap(container, {
          location: initialRequest,
          zoomRounding: fitPoints ? 'smooth' : undefined,
          margin: fitPoints ? [padding, padding, padding, padding] : undefined,
        });

        map.addChild(new api.YMapDefaultSchemeLayer({}));
        map.addChild(new api.YMapDefaultFeaturesLayer({}));

        if (fitPoints) {
          map.addChild(new api.YMapListener({
            onResize: () => {
              const current = locationRef.current;

              if ('bounds' in current) {
                requestAnimationFrame(() => {
                  if (mapRef.current === map && locationRef.current === current) {
                    map.setLocation({bounds: [...current.bounds]});
                  }
                });
              }
            },
          }));
        }

        apiRef.current = api;
        mapRef.current = map;
        markerElementsRef.current = new Map();
        markersRef.current = [];
        appliedLocationRef.current = initialRequest;
        setMapVersion((version) => version + 1);
        setStatus('ready');
      },
      () => {
        if (!cancelled) {
          setStatus('error');
        }
      },
    );

    return () => {
      cancelled = true;
      mapRef.current?.destroy();
      mapRef.current = null;
      markersRef.current = [];
      markerElementsRef.current = new Map();
      apiRef.current = null;
      appliedLocationRef.current = null;
    };
  }, [containerRef, fitPoints]);

  useEffect(() => {
    const map = mapRef.current;

    if (map === null || status !== 'ready') {
      return;
    }

    if (appliedLocationRef.current !== location) {
      appliedLocationRef.current = location;
      map.update({location});
    }
  }, [location, status, mapVersion]);

  useEffect(() => {
    const api = apiRef.current;
    const map = mapRef.current;

    if (api === null || map === null || status !== 'ready') {
      return;
    }

    for (const marker of markersRef.current) {
      map.removeChild(marker);
    }

    markersRef.current = [];
    markerElementsRef.current = new Map();

    for (const offer of offers) {
      const markerElement = document.createElement('span');

      markerElement.className = 'marker';
      markerElement.dataset.offerId = offer.id;
      markerElement.innerHTML = '<svg aria-hidden="true"><use href="#icon-pin"></use></svg>';
      markerElement.setAttribute('aria-label', `Offer pin ${offer.id}`);

      const marker = new api.YMapMarker(
        {coordinates: toLngLat(offer.location)},
        markerElement,
      );

      map.addChild(marker);
      markersRef.current.push(marker);
      markerElementsRef.current.set(offer.id, markerElement);
    }
  }, [offers, status, mapVersion]);

  useEffect(() => {
    for (const [offerId, markerElement] of markerElementsRef.current) {
      markerElement.classList.toggle('marker--active', offerId === activeOfferId);
    }
  }, [activeOfferId, offers, status, mapVersion]);

  return status;
}
