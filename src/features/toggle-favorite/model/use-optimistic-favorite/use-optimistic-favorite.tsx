import {createContext, use, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {ReactNode} from 'react';
import {startTransition, useOptimistic} from 'react';
import {useNavigate} from 'react-router';
import {clearFavoriteIntent, selectConfirmedFavoriteIds, setFavoriteIntent, toggleFavorite} from '@/entities/offer';
import {selectAuthInfo} from '@/entities/user';
import {useApiDispatch} from '@/shared/lib/use-api-dispatch';
import {useSelector, useStore} from 'react-redux';

export const FAVORITE_TOGGLE_ERROR_MESSAGE = 'Could not update favorites. Try again';

export type FavoriteIntents = Readonly<Partial<Record<string, boolean>>>;

interface OptimisticFavoritesContextValue {
  intents: FavoriteIntents;
  pendingIds: readonly string[];
  toggle: (offerId: string, confirmedIsFavorite: boolean) => void;
  error: string | null;
  clearError: () => void;
}

const OptimisticFavoritesContext = createContext<OptimisticFavoritesContextValue | null>(null);

interface FavoriteIntentAction {
  id: string;
  status: boolean;
  revision: number;
}

interface OptimisticFavoritesState {
  intents: Record<string, boolean>;
  revisions: Record<string, number>;
}

const EMPTY_OPTIMISTIC_STATE: OptimisticFavoritesState = {intents: {}, revisions: {}};

function optimisticFavoritesReducer(
  state: OptimisticFavoritesState,
  action: FavoriteIntentAction,
): OptimisticFavoritesState {
  const seenRevision = state.revisions[action.id] ?? 0;

  if (action.revision <= seenRevision) {
    return state;
  }

  return {
    intents: {...state.intents, [action.id]: action.status},
    revisions: {...state.revisions, [action.id]: action.revision},
  };
}

type SettleWaiter = () => void;

function registerWaiter(
  waiters: Map<string, SettleWaiter[]>,
  offerId: string,
  waiter: SettleWaiter,
): void {
  const existing = waiters.get(offerId) ?? [];
  existing.push(waiter);
  waiters.set(offerId, existing);
}

function settleWaiters(waiters: Map<string, SettleWaiter[]>, offerId: string): void {
  const existing = waiters.get(offerId);

  if (existing === undefined) {
    return;
  }

  waiters.delete(offerId);

  for (const waiter of existing) {
    waiter();
  }
}

function settleAllWaiters(waiters: Map<string, SettleWaiter[]>): void {
  for (const [offerId] of waiters) {
    settleWaiters(waiters, offerId);
  }
}

interface PendingState {
  authorized: boolean | null;
  ids: string[];
}

const INITIAL_PENDING_STATE: PendingState = {authorized: null, ids: []};

export function OptimisticFavoritesProvider({children}: {children: ReactNode}) {
  const dispatch = useApiDispatch();
  const store = useStore<Parameters<typeof selectConfirmedFavoriteIds>[0]>();
  const navigate = useNavigate();
  const isAuthorized = useSelector(selectAuthInfo) !== null;

  const [pendingState, setPendingState] = useState<PendingState>(INITIAL_PENDING_STATE);
  const [error, setError] = useState<string | null>(null);

  const [optimisticState, applyOptimisticIntent] = useOptimistic(
    EMPTY_OPTIMISTIC_STATE,
    optimisticFavoritesReducer,
  );

  const desiredRef = useRef(new Map<string, boolean>());
  const inFlightRef = useRef(new Set<string>());
  const waitersRef = useRef(new Map<string, SettleWaiter[]>());
  const revisionRef = useRef(0);
  const authorizedRef = useRef(isAuthorized);

  useEffect(() => {
    authorizedRef.current = isAuthorized;

    desiredRef.current.clear();
    settleAllWaiters(waitersRef.current);
  }, [isAuthorized]);

  const isActiveSession = pendingState.authorized === isAuthorized;
  const activePendingIds = useMemo<readonly string[]>(
    () => (isActiveSession ? pendingState.ids : []),
    [isActiveSession, pendingState.ids],
  );

  const processQueue = useCallback(
    async (offerId: string, authorizedAtStart: boolean) => {
      inFlightRef.current.add(offerId);
      setPendingState((current) => ({
        authorized: authorizedAtStart,
        ids: current.ids.includes(offerId) ? current.ids : [...current.ids, offerId],
      }));

      try {
        for (;;) {
          const desired = desiredRef.current.get(offerId);

          if (desired === undefined) {
            break;
          }

          const confirmed = selectConfirmedFavoriteIds(store.getState()).includes(offerId);

          if (desired === confirmed) {
            desiredRef.current.delete(offerId);
            dispatch(clearFavoriteIntent(offerId));
            settleWaiters(waitersRef.current, offerId);
            break;
          }

          const result = await dispatch(toggleFavorite({offerId, status: desired}));

          if (authorizedRef.current !== authorizedAtStart) {
            dispatch(clearFavoriteIntent(offerId));
            return;
          }

          if (toggleFavorite.fulfilled.match(result)) {
            continue;
          }

          desiredRef.current.delete(offerId);
          dispatch(clearFavoriteIntent(offerId));
          settleWaiters(waitersRef.current, offerId);
          setError(result.payload?.message ?? FAVORITE_TOGGLE_ERROR_MESSAGE);
          break;
        }
      } finally {
        inFlightRef.current.delete(offerId);
        setPendingState((current) => {
          if (current.authorized !== authorizedAtStart) {
            return current;
          }

          return {...current, ids: current.ids.filter((id) => id !== offerId)};
        });
      }
    },
    [dispatch, store],
  );

  const toggle = useCallback(
    (offerId: string, confirmedIsFavorite: boolean) => {
      if (!isAuthorized) {
        void navigate('/login');
        return;
      }

      const current = desiredRef.current.get(offerId) ?? confirmedIsFavorite;
      const next = !current;

      desiredRef.current.set(offerId, next);
      dispatch(setFavoriteIntent({offerId, isFavorite: next}));
      setError(null);

      const settled = new Promise<void>((resolve) => {
        registerWaiter(waitersRef.current, offerId, resolve);
      });

      if (!inFlightRef.current.has(offerId)) {
        void processQueue(offerId, isAuthorized);
      }

      revisionRef.current += 1;
      const revision = revisionRef.current;

      startTransition(async () => {
        applyOptimisticIntent({id: offerId, status: next, revision});
        await settled;
      });
    },
    [isAuthorized, navigate, processQueue, dispatch, applyOptimisticIntent],
  );

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const value = useMemo<OptimisticFavoritesContextValue>(
    () => ({
      intents: optimisticState.intents,
      pendingIds: activePendingIds,
      toggle,
      error,
      clearError,
    }),
    [optimisticState.intents, activePendingIds, toggle, error, clearError],
  );

  return (
    <OptimisticFavoritesContext value={value}>
      {children}
      {error !== null ? (
        <div className="toast-region" aria-live="polite">
          <div className="toast toast--error" role="alert">
            <svg className="toast__icon" aria-hidden="true"><use href="#icon-alert" /></svg>
            <p className="toast__text">{error}</p>
            <button className="toast__close" type="button" onClick={clearError}>
              <svg aria-hidden="true"><use href="#icon-close" /></svg>
              <span className="visually-hidden">Close</span>
            </button>
          </div>
        </div>
      ) : null}
    </OptimisticFavoritesContext>
  );
}

export interface OptimisticFavoriteValue {
  isFavorite: boolean;
  isPending: boolean;
  toggle: () => void;
}

export function useOptimisticFavorite(
  offerId: string,
  confirmedIsFavorite: boolean,
): OptimisticFavoriteValue {
  const context = use(OptimisticFavoritesContext);
  const isAuthorized = useSelector(selectAuthInfo) !== null;

  if (context === null) {
    return {
      isFavorite: isAuthorized && confirmedIsFavorite,
      isPending: false,
      toggle: () => undefined,
    };
  }

  const intent: boolean | undefined = context.intents[offerId];
  const isFavorite = isAuthorized ? intent ?? confirmedIsFavorite : false;

  return {
    isFavorite,
    isPending: context.pendingIds.includes(offerId),
    toggle: () => {
      context.toggle(offerId, confirmedIsFavorite);
    },
  };
}

export function useOptimisticFavoritesCount(confirmedIds: readonly string[]): number {
  return useMemo(() => confirmedIds.length, [confirmedIds]);
}

export function useFavoriteToggleError(): {error: string | null; clearError: () => void} {
  const context = use(OptimisticFavoritesContext);

  return {
    error: context?.error ?? null,
    clearError: context?.clearError ?? (() => undefined),
  };
}
