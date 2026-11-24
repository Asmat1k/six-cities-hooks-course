import {Link, useNavigate} from 'react-router';
import {useMemo, useState} from 'react';
import type {SyntheticEvent} from 'react';
import {changeCity, login, selectLoginError} from '@/app/store';
import {useAppDispatch, useAppSelector} from '@/app/store/hooks';
import {CITY_NAMES} from '@/shared/config/cities';
import './login.css';

// Вход по макету (markup/login.html), с этапа 7 - настоящий: отправка
// идёт thunk-ом POST /login, токен сохраняется и попадает в заголовок
// X-Token последующих запросов. Пароль проверяется по ТЗ (PROJECT.md,
// раздел 5): минимум одна буква и одна цифра; email - просто непустое
// поле (регистрации нет, подходят любые значения).
//
// Справа - кнопка со случайным городом из шести: клик выбирает этот город
// в Redux и ведёт на главную уже с ним. Редирект авторизованного с /login
// на главную выполняет guard в слое app, не сама страница.

// Обложка кнопки города - статичная картинка из вёрстки (как в markup).
const LOGIN_CITY_IMAGE = '/img/offers/15.jpg';

function pickRandomCityName(): string {
  return CITY_NAMES[Math.floor(Math.random() * CITY_NAMES.length)] ?? CITY_NAMES[0];
}

// Буква - любая Unicode-буква (имя может быть и кириллицей), цифра - \d.
export function isPasswordFormatValid(password: string): boolean {
  return /\p{L}/u.test(password) && /\d/u.test(password);
}

export function LoginPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const loginError = useAppSelector(selectLoginError);

  // Название города на кнопке случайно при каждом открытии страницы.
  const randomCityName = useMemo(() => pickRandomCityName(), []);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isEmailValid = email.trim() !== '';
  const isFormValid = isEmailValid && isPasswordFormatValid(password);

  // Асинхронная часть входа: состояние кнопки держит локальный флаг, итог
  // (успех или сообщение об ошибке) приходит из Redux.
  async function submitLogin(): Promise<void> {
    setIsSubmitting(true);

    const result = await dispatch(login({email: email.trim(), password}));

    setIsSubmitting(false);

    if (login.fulfilled.match(result)) {
      // Вошли: на главную без записи входа в историю (replace). navigate
      // в React Router 8 возвращает промис - он не нужен, помечаем void.
      void navigate('/', {replace: true});
    }
  }

  function handleSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!isFormValid || isSubmitting) {
      return;
    }

    // Обработчик события остаётся синхронным; промис входа помечен void
    // осознанно - его результат обрабатывается внутри submitLogin.
    void submitLogin();
  }

  return (
    <>
      <title>Six Cities - Login</title>

      <main className="page__main">
        <div className="container login">
          <section className="login__panel" aria-labelledby="login-title">
            <h1 className="login__title" id="login-title">Sign in</h1>

            <form className="login__form" onSubmit={handleSubmit} noValidate aria-busy={isSubmitting}>
              <div className="login__group">
                <label className="login__label" htmlFor="login-email">E-mail</label>
                <input
                  className="field"
                  id="login-email"
                  type="email"
                  name="email"
                  placeholder="you@example.com"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => {
                    setEmail(event.currentTarget.value);
                  }}
                />
              </div>

              <div className="login__group">
                <label className="login__label" htmlFor="login-password">Password</label>
                <input
                  className="field"
                  id="login-password"
                  type="password"
                  name="password"
                  placeholder="Password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => {
                    setPassword(event.currentTarget.value);
                  }}
                />
                <p className="login__hint" id="login-password-hint">
                  Password must contain at least one letter and one digit
                </p>
              </div>

              {loginError !== null ? (
                <p className="form-error" role="alert">{loginError}</p>
              ) : null}

              <button className="button login__submit" type="submit" disabled={!isFormValid || isSubmitting}>
                {isSubmitting ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
          </section>

          {/* Кнопка случайного города: клик выбирает город в Redux и
              ведёт на главную уже с ним. */}
          <Link
            className="login__city"
            to="/"
            onClick={() => {
              dispatch(changeCity(randomCityName));
            }}
          >
            <img
              className="login__city-image"
              src={LOGIN_CITY_IMAGE}
              width="800"
              height="600"
              alt=""
            />
            <span className="login__city-text">
              <span className="login__city-caption">Explore</span>
              <span className="login__city-name">{randomCityName}</span>
            </span>
          </Link>
        </div>
      </main>
    </>
  );
}
