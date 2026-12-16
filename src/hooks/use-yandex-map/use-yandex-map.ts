import {useEffect, useRef, useState, type RefObject} from 'react';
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

interface MapLocationRequest {
  center: LngLat;
  zoom: number;
}

function readYandexMapsApiKeyValue(): string {
  return import.meta.env.VITE_YANDEX_MAPS_KEY ?? '';
}

function toLngLat(location: YandexMapLocation): LngLat {
  return [location.longitude, location.latitude];
}

export function useYandexMap(
  containerRef: RefObject<HTMLElement | null>,
  city: YandexMapCity,
  offers: readonly YandexMapPoint[],
  activeOfferId: string | null,
): YandexMapStatus {
  const [status, setStatus] = useState<YandexMapStatus>(() =>
    readYandexMapsApiKeyValue() === '' ? 'no-key' : 'loading',
  );

  const [mapVersion, setMapVersion] = useState(0);

  const cityRef = useRef(city);

  useEffect(() => {
    cityRef.current = city;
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

        const initialLocation = cityRef.current.location;
        const initialRequest: MapLocationRequest = {
          center: toLngLat(initialLocation),
          zoom: initialLocation.zoom,
        };
        const map = new api.YMap(container, {location: initialRequest});

        map.addChild(new api.YMapDefaultSchemeLayer({}));
        map.addChild(new api.YMapDefaultFeaturesLayer({}));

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
  }, [containerRef]);

  useEffect(() => {
    const map = mapRef.current;

    if (map === null || status !== 'ready') {
      return;
    }

    const applied = appliedLocationRef.current;
    const nextRequest: MapLocationRequest = {
      center: toLngLat(city.location),
      zoom: city.location.zoom,
    };

    const isSameLocation =
      applied !== null &&
      applied.zoom === nextRequest.zoom &&
      applied.center[0] === nextRequest.center[0] &&
      applied.center[1] === nextRequest.center[1];

    if (isSameLocation) {
      return;
    }

    appliedLocationRef.current = nextRequest;
    map.update({location: nextRequest});
  }, [city, status, mapVersion]);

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
