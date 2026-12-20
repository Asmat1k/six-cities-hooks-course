import {addTransitionType, startTransition, useEffect, useRef, useState, type ReactNode} from 'react';
import {useLocation, useNavigationType, useOutlet} from 'react-router';
import {readNavigationIndex, resolveRouteTransitionType} from '../lib/route-transition';

interface DisplayedRoute {
  pathname: string;
  element: ReactNode;
}

export function useAnimatedOutlet(): DisplayedRoute {
  const outlet = useOutlet();
  const location = useLocation();
  const navigationType = useNavigationType();

  const [displayed, setDisplayed] = useState<DisplayedRoute>(() => ({
    pathname: location.pathname,
    element: outlet,
  }));

  const lastEntryIndexRef = useRef<number | null>(readNavigationIndex());

  if (location.pathname === displayed.pathname && displayed.element !== outlet) {
    setDisplayed({pathname: displayed.pathname, element: outlet});
  }

  useEffect(() => {
    if (location.pathname === displayed.pathname) {
      return undefined;
    }

    const currentEntryIndex = readNavigationIndex();
    const transitionType = resolveRouteTransitionType(
      displayed.pathname,
      location.pathname,
      navigationType,
      lastEntryIndexRef.current,
      currentEntryIndex,
    );

    lastEntryIndexRef.current = currentEntryIndex;

    const swapTask = window.setTimeout(() => {
      startTransition(() => {
        if (transitionType !== null) {
          addTransitionType(transitionType);
        }

        setDisplayed({pathname: location.pathname, element: outlet});
      });
    }, 0);

    return () => {
      window.clearTimeout(swapTask);
    };
  }, [location, displayed.pathname, outlet, navigationType]);

  return displayed;
}
