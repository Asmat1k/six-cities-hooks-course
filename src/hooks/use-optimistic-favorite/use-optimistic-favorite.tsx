import {createContext, useCallback, useContext, useEffect, useMemo, useRef, useState} from 'react';
import type {ReactNode} from 'react';
import {startTransition, useOptimistic} from 'react';
import {useNavigate} from 'react-router';
import {selectAuthInfo, selectFavoriteIds, toggleFavorite} from '@/app/store';
import {useAppDispatch, useAppSelector, useAppStore} from '@/app/store/hooks';

// H9. `useOptimisticFavorite(offerId, isFavorite)` - оптимистичное
// избранное: кнопка закладки и счётчик в шапке меняются СРАЗУ, не дожидаясь
// сервера; при ошибке состояние откатывается к подтверждённому и
// показывается сообщение (тост).
//
// M5 (React 19.0): внутренний слой переведён на useOptimistic поверх
// подтверждённого состояния Redux. Подтверждение - срез favorites (множество
// id из ответов GET /offers, GET /favorite и POST /favorite); намерения -
// useOptimistic с чистым редьюсером, которому передаётся АБСОЛЮТНОЕ
// намерение {id, status, revision}, а не toggle: каждое намерение
// уникально (ревизия монотонна), вытесненная ревизия не применяется
// повторно при наложении переходов.
//
// Откат ручного UI-слоя удалён: оптимистичное обновление вызывается
// внутри startTransition(async ...) и переход ждёт разрешения СВОЕГО
// намерения очередью; когда переход завершается, useOptimistic сам
// возвращается к подтверждённой базе - при успехе она уже совпала с
// намерением, при ошибке намерение исчезает и кнопка/счётчик честно
// откатываются. Подтверждённая база остаётся единственным источником
// правды.
//
// Снаружи не изменилось ничего (контракт - тесты хука):
//   - сериализация POST по id: по каждому предложению летит максимум
//     один запрос, цикл очереди дорабатывает каждое желание после
//     ответа - итог быстрых кликов совпадает с последним намерением
//     пользователя и с сервером;
//   - сверка с сервером: цикл завершается, только когда подтверждённое
//     состояние совпало с желанием;
//   - ответы «старой сессии» отсекаются (вход/выход в полёте);
//   - гость уходит на /login БЕЗ запроса на изменение.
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

// Абсолютное намерение для чистого редьюсера: не «переключи», а «стало
// так», с монотонной ревизией.
interface FavoriteIntentAction {
  id: string;
  status: boolean;
  revision: number;
}

interface OptimisticFavoritesState {
  intents: Record<string, boolean>;
  // Последняя применённая ревизия по id: вытесненные (завершённые)
  // намерения не применяются повторно при наложении переходов.
  revisions: Record<string, number>;
}

const EMPTY_OPTIMISTIC_STATE: OptimisticFavoritesState = {intents: {}, revisions: {}};

// Редьюсер чистый и абсолютный: последняя ревизия побеждает, устаревшая
// игнорируется.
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

// Ожидание id: переход, применивший намерение, ждёт, когда очередь
// доработает до него.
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

// Ожидающие запросы привязаны к состоянию сеанса: после входа/выхода
// прежние не показываются (устаревание вычисляется при рендере, без
// синхронного setState в эффекте).
interface PendingState {
  authorized: boolean | null;
  ids: string[];
}

const INITIAL_PENDING_STATE: PendingState = {authorized: null, ids: []};

export function OptimisticFavoritesProvider({children}: {children: ReactNode}) {
  const dispatch = useAppDispatch();
  const store = useAppStore();
  const navigate = useNavigate();
  const isAuthorized = useAppSelector((state) => selectAuthInfo(state) !== null);

  const [pendingState, setPendingState] = useState<PendingState>(INITIAL_PENDING_STATE);
  const [error, setError] = useState<string | null>(null);

  // useOptimistic поверх подтверждённой базы (база - первый аргумент):
  // пока переход активен, показываются намерения; завершение перехода
  // возвращает базу, и потребители читают подтверждённое состояние из Redux.
  const [optimisticState, applyOptimisticIntent] = useOptimistic(
    EMPTY_OPTIMISTIC_STATE,
    optimisticFavoritesReducer,
  );

  // Очередь живёт вне рендеров: желания, полёт, ожидания, ревизии.
  const desiredRef = useRef(new Map<string, boolean>());
  const inFlightRef = useRef(new Set<string>());
  const waitersRef = useRef(new Map<string, SettleWaiter[]>());
  const revisionRef = useRef(0);
  // Состояние сеанса для цикла очереди: начатый цикл сверяется с ним
  // после каждого ответа и останавливается, если сеанс сменился.
  const authorizedRef = useRef(isAuthorized);

  useEffect(() => {
    authorizedRef.current = isAuthorized;

    // Желания и ожидания прошлой сессии недействительны: подтверждённое
    // состояние перезагрузится каталогом и избранным, а зависшие переходы
    // закрываются - их оптимистичные намерения откатятся сами.
    desiredRef.current.clear();
    settleAllWaiters(waitersRef.current);
  }, [isAuthorized]);

  // Показываются только ожидающие запросы ТЕКУЩЕГО сеанса.
  const isActiveSession = pendingState.authorized === isAuthorized;
  const activePendingIds = useMemo<readonly string[]>(
    () => (isActiveSession ? pendingState.ids : []),
    [isActiveSession, pendingState.ids],
  );

  // Цикл очереди по одному id: крутится, пока подтверждённое состояние
  // не совпадёт с последним желанием. Новое желание в полёте не отменяет
  // запрос - оно будет обработано следующим витком. Завершение цикла
  // (успех или сбой) отпускает все переходы, применившие намерения этого
  // id: useOptimistic откатится к подтверждённой базе.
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

          const confirmed = selectFavoriteIds(store.getState()).includes(offerId);

          // Подтверждённое состояние догнало последнее намерение.
          if (desired === confirmed) {
            desiredRef.current.delete(offerId);
            settleWaiters(waitersRef.current, offerId);
            break;
          }

          const result = await dispatch(toggleFavorite({offerId, status: desired}));

          // Сеанс сменился (вход/выход в полёте): ответ не наш, очередь
          // останавливается, ожидания уже отпущены эффектом сеанса.
          if (authorizedRef.current !== authorizedAtStart) {
            return;
          }

          if (toggleFavorite.fulfilled.match(result)) {
            // Подтверждение записано в Redux; виток перепроверит желание.
            continue;
          }

          // Сбой: намерения отпускаются (откат произойдёт при завершении
          // переходов), показывается сообщение.
          desiredRef.current.delete(offerId);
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
        // Гостя - на страницу входа, запрос на изменение не отправляется.
        void navigate('/login');
        return;
      }

      const current = desiredRef.current.get(offerId) ?? confirmedIsFavorite;
      const next = !current;

      desiredRef.current.set(offerId, next);
      setError(null);

      // Ожидание регистрируется до запуска очереди: цикл может завершить
      // работу по желанию этого же перехода.
      const settled = new Promise<void>((resolve) => {
        registerWaiter(waitersRef.current, offerId, resolve);
      });

      if (!inFlightRef.current.has(offerId)) {
        void processQueue(offerId, isAuthorized);
      }

      // Оптимистичное обновление - внутри перехода: применение абсолютного
      // намерения, затем ожидание его разрешения очередью. Завершение
      // перехода возвращает useOptimistic к подтверждённой базе.
      revisionRef.current += 1;
      const revision = revisionRef.current;

      startTransition(async () => {
        applyOptimisticIntent({id: offerId, status: next, revision});
        await settled;
      });
    },
    [isAuthorized, navigate, processQueue],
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

// Стабильное «пустое» значение намерений вне провайдера.
const EMPTY_INTENTS_VALUE: FavoriteIntents = {};

// Активные намерения целиком (H9): для представлений, которым нужна карта
// id -> желание (видимый список избранного строится по ней же, как счётчик).
export function useOptimisticFavoriteIntents(): FavoriteIntents {
  const context = useContext(OptimisticFavoritesContext);

  return context?.intents ?? EMPTY_INTENTS_VALUE;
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
