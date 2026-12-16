import {Link, useNavigate} from 'react-router';
import {useMemo, useState} from 'react';
import type {SyntheticEvent} from 'react';
import {changeCity, login, selectLoginError} from '@/app/store';
import {useAppDispatch, useAppSelector} from '@/app/store/hooks';
import {CITY_NAMES} from '@/shared/config/cities';
import './login.css';

const LOGIN_CITY_IMAGE = '/img/offers/15.jpg';

function pickRandomCityName(): string {
  return CITY_NAMES[Math.floor(Math.random() * CITY_NAMES.length)] ?? CITY_NAMES[0];
}

export function isPasswordFormatValid(password: string): boolean {
  return /\p{L}/u.test(password) && /\d/u.test(password);
}

export function LoginPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const loginError = useAppSelector(selectLoginError);

  const randomCityName = useMemo(() => pickRandomCityName(), []);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isEmailValid = email.trim() !== '';
  const isFormValid = isEmailValid && isPasswordFormatValid(password);

  async function submitLogin(): Promise<void> {
    setIsSubmitting(true);

    const result = await dispatch(login({email: email.trim(), password}));

    setIsSubmitting(false);

    if (login.fulfilled.match(result)) {
      void navigate('/', {replace: true});
    }
  }

  function handleSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!isFormValid || isSubmitting) {
      return;
    }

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
