import {Link} from 'react-router';
import {useLocation} from 'react-router';
import type {AuthInfo} from '@/entities/user';
import {Logo} from '@/shared/ui/logo/logo';

const SIGN_IN_PATH = '/login';
const FAVORITES_PATH = '/favorites';

interface HeaderProps {
  auth: AuthInfo | null;
  favoritesCount: number;
  onSignOut: () => void;
}

// Шапка из вёрстки: логотип и блок пользователя. С этапа 7 статус сессии
// настоящий: гость видит «Sign in», авторизованный - email, число
// избранного и «Sign out» (markup/favorites.html). Данные приходят из
// layout приложения; здесь только отображение и кнопка выхода.
export function Header({auth, favoritesCount, onSignOut}: HeaderProps) {
  const pathname = useLocation().pathname;

  if (!auth) {
    return (
      <header className="header">
        <div className="container header__inner">
          <Logo />
          <nav className="user-nav" aria-label="Пользователь">
            <Link
              className="user-nav__link"
              to={SIGN_IN_PATH}
              aria-current={pathname === SIGN_IN_PATH ? 'page' : undefined}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path
                  d="M12 4h4v12h-4M8 6l-4 4 4 4M4 10h8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              Sign in
            </Link>
          </nav>
        </div>
      </header>
    );
  }

  return (
    <header className="header">
      <div className="container header__inner">
        <Logo />
        <nav className="user-nav" aria-label="Пользователь">
          <Link className="user-nav__link" to={FAVORITES_PATH}>
            <img
              className="user-nav__avatar"
              src={auth.avatarUrl}
              width="32"
              height="32"
              alt=""
            />
            <span className="user-nav__email">{auth.email}</span>
            <span className="user-nav__count" aria-label={`В избранном: ${String(favoritesCount)}`}>
              {favoritesCount}
            </span>
          </Link>
          <button className="user-nav__link user-nav__link--signout" type="button" onClick={onSignOut}>
            <span className="user-nav__label">Sign out</span>
            <svg
              width="20"
              height="20"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M8 4H4v12h4M12 6l4 4-4 4M16 10H8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </nav>
      </div>
    </header>
  );
}
