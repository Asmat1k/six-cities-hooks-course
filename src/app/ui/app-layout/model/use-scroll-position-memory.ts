import {useEffect, useLayoutEffect, useRef} from 'react';
import {NavigationType, useLocation, useNavigationType, type Location} from 'react-router';
import {saveMainSnapshot} from '../../../routes/main-history';

export const MAIN_PATH = '/';

export function useScrollPositionMemory(displayedPathname: string, mainLocation: Location) {
  const location = useLocation();
  const navigationType = useNavigationType();

  const scrollPositionsRef = useRef(new Map<string, number>());
  const locationRef = useRef(location);
  const displayedRef = useRef(displayedPathname);
  const lastDisplayedPathnameRef = useRef(displayedPathname);

  useLayoutEffect(() => {
    locationRef.current = location;
    displayedRef.current = displayedPathname;
  }, [location, displayedPathname]);

  useEffect(() => {
    function handleScroll() {
      if (displayedRef.current !== locationRef.current.pathname) {
        return;
      }

      const currentKey = locationRef.current.key;

      scrollPositionsRef.current.set(currentKey, window.scrollY);

      if (locationRef.current.pathname === MAIN_PATH) {
        saveMainSnapshot(currentKey, window.scrollY);
      }
    }

    window.addEventListener('scroll', handleScroll, {passive: true});
    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  useLayoutEffect(() => {
    const leftMain = lastDisplayedPathnameRef.current === MAIN_PATH && displayedPathname !== MAIN_PATH;

    lastDisplayedPathnameRef.current = displayedPathname;

    if (!leftMain || mainLocation.pathname !== MAIN_PATH) {
      return;
    }

    saveMainSnapshot(
      mainLocation.key,
      scrollPositionsRef.current.get(mainLocation.key) ?? 0,
    );
  }, [displayedPathname, mainLocation]);

  useLayoutEffect(() => {
    if (navigationType !== NavigationType.Pop) {
      return;
    }

    const savedScrollY = scrollPositionsRef.current.get(location.key);

    if (savedScrollY !== undefined) {
      window.scrollTo(0, savedScrollY);
    }
  }, [displayedPathname, location, navigationType]);
}
