import {useEffect, type ReactNode} from 'react';
import {Provider} from 'react-redux';
import {ScrollRestoration} from 'react-router';
import {
  checkAuth,
  logout,
  selectAuthCheckError,
  selectAuthInfo,
  selectIsCheckingAuth,
  selectVerifiedToken,
} from '@/entities/user';
import {fetchOffers, selectFavoriteIds} from '@/entities/offer';
import {appStore} from '@/app/store';
import type {AppStore} from '@/app/store';
import {useAppDispatch, useAppSelector} from '@/app/store/hooks';
import {readToken} from '@/shared/api/token';
import {Icons} from '@/shared/ui/icons/icons';
import {
  OptimisticFavoritesProvider,
  useOptimisticFavoritesCount,
} from '@/features/toggle-favorite';
import {Footer} from '../footer/footer';
import {Header} from '../header/header';
import {LayoutRoutes} from './ui/layout-routes';
import {OfflineBanner} from './ui/offline-banner';
import {OfferOnlineRecovery} from './model/offer-online-recovery';
import {SessionScreen} from './ui/session-screen';

function AppLayoutContent({mainSlot}: {mainSlot?: ReactNode}) {
  const dispatch = useAppDispatch();
  const authInfo = useAppSelector(selectAuthInfo);
  const verifiedToken = useAppSelector(selectVerifiedToken);
  const isAuthorized = authInfo !== null;
  const favoriteIds = useAppSelector(selectFavoriteIds);

  const favoritesCount = useOptimisticFavoritesCount(favoriteIds);

  useEffect(() => {
    void dispatch(checkAuth());
  }, [dispatch]);

  useEffect(() => {
    void dispatch(fetchOffers());
  }, [dispatch, isAuthorized]);

  const isCheckingAuth = useAppSelector(selectIsCheckingAuth);
  const authCheckError = useAppSelector(selectAuthCheckError);
  const isSessionKnown =
    !isCheckingAuth && authCheckError === null && verifiedToken === readToken();

  return (
    <>
      <OfferOnlineRecovery />
      <Icons />
      <div className="page">
        <OfflineBanner />
        <Header
          auth={authInfo}
          favoritesCount={favoritesCount}
          onSignOut={() => {
            void dispatch(logout());
          }}
        />
        <div className="page__routes">
          <LayoutRoutes
            mainSlot={mainSlot}
            fallback={isSessionKnown ? null : <SessionScreen error={authCheckError} />}
          />
        </div>
        <Footer />
      </div>
      <ScrollRestoration />
    </>
  );
}

export function AppLayout({
  mainSlot,
  store = appStore,
}: {
  mainSlot?: ReactNode;
  store?: AppStore;
}) {
  return (
    <Provider store={store}>
      <OptimisticFavoritesProvider>
        <AppLayoutContent mainSlot={mainSlot} />
      </OptimisticFavoritesProvider>
    </Provider>
  );
}
