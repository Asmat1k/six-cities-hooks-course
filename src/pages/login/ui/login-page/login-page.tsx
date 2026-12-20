import {Link, useNavigate} from 'react-router';
import {useMemo, useState} from 'react';
import type {SyntheticEvent} from 'react';
import {changeCity} from '@/entities/city';
import {login, selectLoginError} from '@/entities/user';
import {useApiDispatch} from '@/shared/lib/use-api-dispatch';
import {useSelector} from 'react-redux';
import {CITY_NAMES} from '@/shared/config/cities';
import './login.css';

const LOGIN_CITY_IMAGE = '/img/offers/15.jpg';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_ERROR_MESSAGE = 'Enter a valid email address.';
const PASSWORD_NO_DIGIT_MESSAGE = 'The password has no digits. Add at least one digit.';
const PASSWORD_NO_LETTER_MESSAGE = 'The password has no letters. Add at least one letter.';

function pickRandomCityName(): string {
  return CITY_NAMES[Math.floor(Math.random() * CITY_NAMES.length)] ?? CITY_NAMES[0];
}

export function isPasswordFormatValid(password: string): boolean {
  return /\p{L}/u.test(password) && /\d/u.test(password);
}

export function LoginPage() {
  const dispatch = useApiDispatch();
  const navigate = useNavigate();
  const loginError = useSelector(selectLoginError);

  const randomCityName = useMemo(() => pickRandomCityName(), []);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isEmailTouched, setIsEmailTouched] = useState(false);
  const [isPasswordTouched, setIsPasswordTouched] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const trimmedEmail = email.trim();
  const isEmailValid = EMAIL_PATTERN.test(trimmedEmail);
  const isPasswordValid = isPasswordFormatValid(password);
  const isFormValid = isEmailValid && isPasswordValid;
  const hasPasswordDigit = /\d/u.test(password);
  const showEmailError = (email !== '' || isEmailTouched) && !isEmailValid;
  const showPasswordError = (password !== '' || isPasswordTouched) && !isPasswordValid;
  const passwordErrorMessage = hasPasswordDigit
    ? PASSWORD_NO_LETTER_MESSAGE
    : PASSWORD_NO_DIGIT_MESSAGE;

  async function submitLogin(): Promise<void> {
    setIsSubmitting(true);

    const result = await dispatch(login({email: trimmedEmail, password}));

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
                  className={showEmailError ? 'field field--error' : 'field'}
                  id="login-email"
                  type="email"
                  name="email"
                  placeholder="you@example.com"
                  autoComplete="email"
                  required
                  aria-invalid={showEmailError}
                  aria-describedby={showEmailError ? 'login-email-error' : undefined}
                  value={email}
                  onChange={(event) => {
                    setEmail(event.currentTarget.value);
                  }}
                  onBlur={() => {
                    setIsEmailTouched(true);
                  }}
                />
                {showEmailError ? (
                  <p className="form-error" id="login-email-error">{EMAIL_ERROR_MESSAGE}</p>
                ) : null}
              </div>

              <div className="login__group">
                <label className="login__label" htmlFor="login-password">Password</label>
                <input
                  className={showPasswordError ? 'field field--error' : 'field'}
                  id="login-password"
                  type="password"
                  name="password"
                  placeholder="Password"
                  autoComplete="current-password"
                  required
                  aria-invalid={showPasswordError}
                  aria-describedby={
                    showPasswordError
                      ? 'login-password-hint login-password-error'
                      : 'login-password-hint'
                  }
                  value={password}
                  onChange={(event) => {
                    setPassword(event.currentTarget.value);
                  }}
                  onBlur={() => {
                    setIsPasswordTouched(true);
                  }}
                />
                <p className="login__hint" id="login-password-hint">
                  Password must contain at least one letter and one digit
                </p>
                {showPasswordError ? (
                  <p className="form-error" id="login-password-error">
                    {passwordErrorMessage}
                  </p>
                ) : null}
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
