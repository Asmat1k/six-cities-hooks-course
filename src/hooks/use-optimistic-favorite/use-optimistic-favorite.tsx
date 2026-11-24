import {createContext, useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react';
import type {ReactNode} from 'react';
import {useNavigate} from 'react-router';
import {selectAuthInfo, selectFavoriteIds, toggleFavorite} from '@/app/store';
import {useAppDispatch, useAppSelector, useAppStore} from '@/app/store/hooks';

// H9. `useOptimisticFavorite(offerId, isFavorite)` - оптимистичное
// избранное: кнопка закладки и счётчик в шапке меняются СРАЗУ, не дожидаясь
// сервера; при ошибке состояние откатывается к подтверждённому и
// показывается сообщение (тост).
//
// Подтверждённое состояние - Redux (срез favorites: множество id из
// ответов GET /offers, GET /favorite и POST /favorite). Поверх него -
// общий слой намерений: провайдер держит последнее желание пользователя
// по каждому id и очередь отправки.
//
// Быстрые повторные клики не ломают состояние (сериализация по id):
//   - клик переключает намерение мгновенно (иконка и счётчик);
//   - по каждому id летит максимум ОДИН запрос; следующие намерения
//     обрабатывает цикл очереди после его ответа;
//   - цикл завершается, когда подтверждённое состояние совпало с
//     последним намерением - итог всегда совпадает с последним кликом
//     пользователя и с сервером;
//   - при сбое намерение снимается (откат к подтверждённому), показывается
//     сообщение; очередь по этому id останавливается.
//
// Гостя кнопка уводит на /login БЕЗ запроса на изменение. Ответы «старой
// сессии» (выход во время полёта) отсекаются: намерения привязаны к
// состоянию сеанса - после входа/выхода показанные намерения прошлой
// сессии игнорируются, а цикл, начатый до смены сеанса, останавливается.
//
// Компоненты в изоляции (без провайдера - unit-тесты карточек) получают
// честную деградацию: подтверждённое состояние и кнопка без действия;
// в приложении провайдер один, в каркасе.

export const FAVORITE_TOGGLE_ERROR_MESSAGE = 'Could not update favorites. Try again';

// Значения намерений опциональны: у id без намерения нет записи.
export type FavoriteIntents = Readonly<Partial<Record<string, boolean>>>;

interface OptimisticFavoritesContextValue {
  // Активные намерения по id: что должен видеть пользователь ПРЯМО СЕЙЧАС.
  intents: FavoriteIntents;
  // id с летящим запросом (для блокировки повторов и статуса кнопки).
  pendingIds: readonly string[];
  toggle: (offerId: string, confirmedIsFavorite: boolean) => void;
  error: string | null;
  clearError: () => void;
}

const OptimisticFavoritesContext = createContext<OptimisticFavoritesContextValue | null>(null);

// Слой намерений привязан к состоянию сеанса: после входа/выхода прежние
// намерения не показываются (устаревание вычисляется при рендере, без
// синхронного setState в эффекте).
interface IntentsState {
  authorized: boolean | null;
  intents: Record<string, boolean>;
  pendingIds: string[];
}

const INITIAL_INTENTS_STATE: IntentsState = {authorized: null, intents: {}, pendingIds: []};

// Стабильные «пустые» значения для неактивного сеанса.
const EMPTY_INTENTS: FavoriteIntents = {};
const EMPTY_PENDING_IDS: readonly string[] = [];

export function OptimisticFavoritesProvider({children}: {children: ReactNode}) {
  const dispatch = useAppDispatch();
  const store = useAppStore();
  const navigate = useNavigate();
  const isAuthorized = useAppSelector((state) => selectAuthInfo(state) !== null);

  const [intentsState, setIntentsState] = useState<IntentsState>(INITIAL_INTENTS_STATE);
  const [error, setError] = useState<string | null>(null);

  // Желания и полёт - в ref: очередь живёт вне рендеров.
  const desiredRef = useRef(new Map<string, boolean>());
  const inFlightRef = useRef(new Set<string>());
  // Состояние сеанса для цикла очереди: запущенный цикл сверяется с ним
  // после каждого ответа и останавливается, если сеанс сменился.
  const authorizedRef = useRef(isAuthorized);

  useEffect(() => {
    authorizedRef.current = isAuthorized;

    // Намерения прошлой сессии недействительны: подтверждённое состояние
    // перезагрузится каталогом и избранным.
    desiredRef.current.clear();
  }, [isAuthorized]);

  // Показываются только намерения ТЕКУЩЕГО сеанса.
  const isActiveSession = intentsState.authorized === isAuthorized;
  const activeIntents = useMemo<FavoriteIntents>(
    () => (isActiveSession ? intentsState.intents : EMPTY_INTENTS),
    [isActiveSession, intentsState.intents],
  );
  const activePendingIds = useMemo<readonly string[]>(
    () => (isActiveSession ? intentsState.pendingIds : EMPTY_PENDING_IDS),
    [isActiveSession, intentsState.pendingIds],
  );

  // Цикл очереди по одному id: крутится, пока подтверждённое состояние
  // не совпадёт с последним желанием. Новое желание в полёте не отменяет
  // запрос - оно будет обработано следующим витком.
  const processQueue = useCallback(
    async (offerId: string, authorizedAtStart: boolean) => {
      inFlightRef.current.add(offerId);
      setIntentsState((current) => ({
        ...current,
        authorized: authorizedAtStart,
        pendingIds: current.pendingIds.includes(offerId)
          ? current.pendingIds
          : [...current.pendingIds, offerId],
      }));

      try {
        for (;;) {
          const desired = desiredRef.current.get(offerId);

          if (desired === undefined) {
            break;
          }

          const confirmed = selectFavoriteIds(store.getState()).includes(offerId);

          // Подтверждённое состояние догнало последнее намерение.
          if (desired === confirmed) {
            desiredRef.current.delete(offerId);
            setIntentsState((current) => {
              if (current.authorized !== authorizedAtStart) {
                return current;
              }

              const nextIntents: Record<string, boolean> = {};

              for (const [id, status] of Object.entries(current.intents)) {
                if (id !== offerId) {
                  nextIntents[id] = status;
                }
              }

              return {...current, intents: nextIntents};
            });
            break;
          }

          const result = await dispatch(toggleFavorite({offerId, status: desired}));

          // Сеанс сменился (вход/выход в полёте): ответ не наш, состояние
          // трогать нельзя.
          if (authorizedRef.current !== authorizedAtStart) {
            return;
          }

          if (toggleFavorite.fulfilled.match(result)) {
            // Подтверждение записано в Redux; виток перепроверит желание -
            // пока оно совпадает с подтверждённым, цикл завершится.
            continue;
          }

          // Сбой: откат к подтверждённому + сообщение.
          desiredRef.current.delete(offerId);
          setIntentsState((current) => {
            if (current.authorized !== authorizedAtStart) {
              return current;
            }

            const nextIntents: Record<string, boolean> = {};

            for (const [id, status] of Object.entries(current.intents)) {
              if (id !== offerId) {
                nextIntents[id] = status;
              }
            }

            return {...current, intents: nextIntents};
          });
          setError(result.payload?.message ?? FAVORITE_TOGGLE_ERROR_MESSAGE);
          break;
        }
      } finally {
        inFlightRef.current.delete(offerId);
        setIntentsState((current) => {
          if (current.authorized !== authorizedAtStart) {
            return current;
          }

          return {...current, pendingIds: current.pendingIds.filter((id) => id !== offerId)};
        });
      }
    },
    [dispatch, store],
  );

  const toggle = useCallback(
    (offerId: string, confirmedIsFavorite: boolean) => {
      if (!isAuthorized) {
        // Гостя - на страницу входа, запрос на изменение не отправляется.
        void navigate('/login');
        return;
      }

      const current = desiredRef.current.get(offerId) ?? confirmedIsFavorite;
      const next = !current;

      desiredRef.current.set(offerId, next);
      setError(null);
      setIntentsState((current2) => ({
        authorized: isAuthorized,
        intents: {...current2.intents, [offerId]: next},
        pendingIds: current2.pendingIds,
      }));

      if (!inFlightRef.current.has(offerId)) {
        void processQueue(offerId, isAuthorized);
      }
    },
    [isAuthorized, navigate, processQueue],
  );

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const value = useMemo<OptimisticFavoritesContextValue>(
    () => ({
      intents: activeIntents,
      pendingIds: activePendingIds,
      toggle,
      error,
      clearError,
    }),
    [activeIntents, activePendingIds, toggle, error, clearError],
  );

  return (
    <OptimisticFavoritesContext value={value}>
      {children}
      {error !== null ? (
        // Тост об ошибке (markup/states.html): страница продолжает работать.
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
  // Что показывать на кнопке прямо сейчас: намерение или подтверждённое.
  isFavorite: boolean;
  // Летит ли запрос по этому предложению.
  isPending: boolean;
  toggle: () => void;
}

export function useOptimisticFavorite(
  offerId: string,
  confirmedIsFavorite: boolean,
): OptimisticFavoriteValue {
  // useContext (не use): контекст здесь опциональный, и значение null
  // легитимно - «use» бросил бы исключение до проверки.
  const context = useContext(OptimisticFavoritesContext);

  // Без провайдера (изоляционные тесты карточек) - деградация: показываем
  // подтверждённое состояние, кнопка ничего не меняет.
  if (context === null) {
    return {
      isFavorite: confirmedIsFavorite,
      isPending: false,
      toggle: () => undefined,
    };
  }

  const intent: boolean | undefined = context.intents[offerId];
  const isFavorite = intent ?? confirmedIsFavorite;

  return {
    isFavorite,
    isPending: context.pendingIds.includes(offerId),
    toggle: () => {
      context.toggle(offerId, confirmedIsFavorite);
    },
  };
}

// Счётчик для шапки: подтверждённое число ± активные намерения.
// Меняется мгновенно вместе с первой кнопкой и возвращается при откате.
export function useOptimisticFavoritesCount(confirmedIds: readonly string[]): number {
  const context = useContext(OptimisticFavoritesContext);

  if (context === null) {
    return confirmedIds.length;
  }

  const confirmedSet = new Set(confirmedIds);
  let count = confirmedIds.length;

  for (const [offerId, intent] of Object.entries(context.intents)) {
    if (intent && !confirmedSet.has(offerId)) {
      count += 1;
    }

    if (!intent && confirmedSet.has(offerId)) {
      count -= 1;
    }
  }

  return count;
}

// Сообщение об ошибке переключения: тост показывает сам провайдер,
// хук ниже даёт читать и закрывать его тестам и внешним слоям.
export function useFavoriteToggleError(): {error: string | null; clearError: () => void} {
  const context = useContext(OptimisticFavoritesContext);

  return {
    error: context?.error ?? null,
    clearError: context?.clearError ?? (() => undefined),
  };
}
