import {Activity, useMemo, useState, ViewTransition, type ReactNode} from 'react';
import {
  UNSAFE_LocationContext as RouterLocationContext,
  useLocation,
  useNavigationType,
  type Location,
  type NavigationType,
} from 'react-router';
import {NO_TRANSITION_CLASSES, ROUTE_ENTER_CLASSES, ROUTE_EXIT_CLASSES} from '../lib/route-transition';
import {useAnimatedOutlet} from '../model/use-animated-outlet';
import {MAIN_PATH, useScrollPositionMemory} from '../model/use-scroll-position-memory';

interface MainRouterContext {
  location: Location;
  navigationType: NavigationType;
}

interface LayoutRoutesProps {
  mainSlot?: ReactNode;
  fallback: ReactNode;
}

export function LayoutRoutes({mainSlot, fallback}: LayoutRoutesProps) {
  const location = useLocation();
  const navigationType = useNavigationType();
  const displayed = useAnimatedOutlet();
  const isMainDisplayed = displayed.pathname === MAIN_PATH;

  const liveContext = useMemo<MainRouterContext>(
    () => ({location, navigationType}),
    [location, navigationType],
  );
  const isMainRouteActive = location.pathname === MAIN_PATH;
  const [frozenMainContext, setFrozenMainContext] = useState<MainRouterContext>(liveContext);

  if (isMainRouteActive && frozenMainContext.location !== location) {
    setFrozenMainContext(liveContext);
  }

  const mainRouterContext = isMainRouteActive ? liveContext : frozenMainContext;

  useScrollPositionMemory(displayed.pathname, frozenMainContext.location);

  if (fallback !== null) {
    return fallback;
  }

  const mainElement =
    mainSlot === undefined ? null : (
      <RouterLocationContext value={mainRouterContext}>
        {mainSlot}
      </RouterLocationContext>
    );

  return (
    <>
      <Activity mode={isMainDisplayed ? 'visible' : 'hidden'}>
        {mainElement}
      </Activity>
      <ViewTransition
        name="route"
        key={displayed.pathname}
        enter={ROUTE_ENTER_CLASSES}
        exit={ROUTE_EXIT_CLASSES}
        update={NO_TRANSITION_CLASSES}
      >
        <div className="page__route">
          {isMainDisplayed ? null : displayed.element}
        </div>
      </ViewTransition>
    </>
  );
}
