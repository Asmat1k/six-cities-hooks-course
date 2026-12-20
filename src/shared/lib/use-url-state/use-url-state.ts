import {useCallback} from 'react';
import {useSearchParams} from 'react-router';

export interface SetUrlStateOptions {
  replace?: boolean;
  preventScrollReset?: boolean;
}

export type UrlStateSetter<T> = (value: T | undefined, options?: SetUrlStateOptions) => void;

export function useUrlState<T>(
  name: string,
  defaultValue: T,
  parse: (raw: string | null) => T,
): [T, UrlStateSetter<T>] {
  const [searchParams, setSearchParams] = useSearchParams();

  const value = parse(searchParams.get(name));

  const setValue = useCallback<UrlStateSetter<T>>(
    (nextValue, options) => {
      const nextParams = new URLSearchParams(searchParams);

      if (nextValue === undefined) {
        nextParams.delete(name);
      } else {
        nextParams.set(name, String(nextValue));
      }

      setSearchParams(nextParams, {
        replace: options?.replace ?? false,
        preventScrollReset: options?.preventScrollReset ?? false,
      });
    },
    [name, searchParams, setSearchParams],
  );

  return [value, setValue];
}
