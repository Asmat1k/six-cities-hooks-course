// Служебные состояния страниц (markup/states.html): блок загрузки и
// экран ошибки сервера с кнопкой «Try again». Используются главной,
// страницей предложения, избранным и проверкой сеанса при старте -
// одинаковые состояния на всех экранах.

export function PageLoader({text = 'Loading…'}: {text?: string}) {
  return (
    <div className="loader" role="status">
      <span className="spinner" aria-hidden="true" />
      <span className="loader__text">{text}</span>
    </div>
  );
}

interface RequestErrorProps {
  title?: string;
  text?: string;
  retryText?: string;
  onRetry: () => void;
}

export const REQUEST_ERROR_DEFAULT_TITLE = 'Server is unavailable';
export const REQUEST_ERROR_DEFAULT_TEXT =
  'We could not load the data. Check your connection and try again in a minute.';

export function RequestError({
  title = REQUEST_ERROR_DEFAULT_TITLE,
  text = REQUEST_ERROR_DEFAULT_TEXT,
  retryText = 'Try again',
  onRetry,
}: RequestErrorProps) {
  return (
    <div className="empty" role="alert">
      <svg className="empty__image server-art" viewBox="0 0 160 160" aria-hidden="true">
        <circle className="server-art__bg" cx="80" cy="80" r="64" />
        <rect className="server-art__unit" x="44" y="48" width="72" height="24" rx="6" />
        <rect className="server-art__unit" x="44" y="80" width="72" height="24" rx="6" />
        <circle className="server-art__led" cx="56" cy="60" r="4" />
        <circle className="server-art__led server-art__led--error" cx="56" cy="92" r="4" />
        <path className="server-art__slot" d="M70 60h32M70 92h32" />
        <path className="server-art__cross" d="m98 112 16 16m0-16-16 16" />
      </svg>
      <h2 className="empty__title">{title}</h2>
      <p className="empty__text">{text}</p>
      <button className="button" type="button" onClick={onRetry}>
        {retryText}
      </button>
    </div>
  );
}
