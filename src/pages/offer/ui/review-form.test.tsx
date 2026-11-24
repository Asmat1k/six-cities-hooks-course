import {act, fireEvent, render, screen} from '@testing-library/react';
import {Provider} from 'react-redux';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {ReviewForm} from './review-form';
import {createTestStore, type TestStore} from '@/app/store/create-test-store';
import {STORAGE_PREFIX} from '@/shared/config/variant';

// Тесты формы отзыва (H8 + этап 7): звёзды оценки, валидация кнопки,
// черновик в localStorage, блокировка во время настоящей отправки
// POST /comments/{offerId}, успех с очисткой и удалением черновика,
// ошибка с сохранением данных, синхронизация полей с черновиком из
// другой вкладки (H6, событие storage). Сервер подменяется
// axios-mock-adapter на экземпляре axios тестового хранилища.
// Отрисовку ошибки от мок-состояния проверяет отдельно
// review-form-error.test.tsx.

const OFFER_ID = '7';
const DRAFT_KEY = `${STORAGE_PREFIX}-draft-${OFFER_ID}`;
const VALID_TEXT = 'A quiet cozy place with everything we needed for the weekend.';

function typeValidText() {
  fireEvent.change(screen.getByLabelText('Review text'), {target: {value: VALID_TEXT}});
}

function fillValidForm() {
  fireEvent.click(screen.getByRole('radio', {name: 'good'}));
  typeValidText();
}

let testStore: TestStore;

function renderReviewForm(): void {
  render(
    <Provider store={testStore.store}>
      <ReviewForm offerId={OFFER_ID} />
    </Provider>,
  );
}

function makePostedReview() {
  return {
    id: 'r-new',
    date: '2026-11-24T12:00:00.000Z',
    user: {name: 'Max', avatarUrl: '/img/avatars/user-1.svg', isPro: false},
    comment: VALID_TEXT,
    rating: 4,
  };
}

beforeEach(() => {
  testStore = createTestStore();
  window.localStorage.clear();
});

afterEach(() => {
  testStore.mock.restore();
  window.localStorage.clear();
});

describe('ReviewForm', () => {
  it('renders the rating options and the disabled submit button', () => {
    renderReviewForm();

    for (const label of ['terribly', 'badly', 'not bad', 'good', 'perfect']) {
      expect(screen.getByRole('radio', {name: label})).toBeInTheDocument();
    }

    expect(screen.getByRole('button', {name: 'Submit'})).toBeDisabled();
  });

  it('enables Submit only with a rating and enough text', () => {
    renderReviewForm();

    typeValidText();
    expect(screen.getByRole('button', {name: 'Submit'})).toBeDisabled();

    fireEvent.click(screen.getByRole('radio', {name: 'perfect'}));
    expect(screen.getByRole('button', {name: 'Submit'})).toBeEnabled();
  });

  it('restores the draft from localStorage', () => {
    window.localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({rating: 4, text: 'Saved while typing earlier.'}),
    );

    renderReviewForm();

    expect(screen.getByRole('radio', {name: 'good'})).toBeChecked();
    expect(screen.getByLabelText('Review text')).toHaveValue('Saved while typing earlier.');
  });

  it('blocks the whole form while the server submit is in flight', async () => {
    renderReviewForm();

    let resolveSubmit: ((response: [number, ReturnType<typeof makePostedReview>]) => void) | null = null;
    testStore.mock.onPost(`/comments/${OFFER_ID}`).reply(() => new Promise((resolve) => {
      resolveSubmit = resolve;
    }));

    fillValidForm();
    fireEvent.click(screen.getByRole('button', {name: 'Submit'}));

    expect(screen.getByRole('button', {name: 'Submitting…'})).toBeDisabled();
    expect(screen.getByLabelText('Review text')).toBeDisabled();
    expect(screen.getByRole('radio', {name: 'perfect'})).toBeDisabled();

    // «Сервер» видит запрос несколькими микрозадачами позже отправки.
    await vi.waitFor(() => {
      expect(resolveSubmit).not.toBeNull();
    });

    act(() => {
      resolveSubmit?.([201, makePostedReview()]);
    });

    expect(await screen.findByRole('status')).toHaveTextContent('Your review has been posted.');
    expect(screen.getByLabelText('Review text')).toHaveValue('');
    expect(screen.getByRole('radio', {name: 'good'})).not.toBeChecked();
  });

  it('removes the draft key after a successful submit', async () => {
    renderReviewForm();

    testStore.mock.onPost(`/comments/${OFFER_ID}`).reply(201, makePostedReview());

    fillValidForm();
    expect(window.localStorage.getItem(DRAFT_KEY)).not.toBeNull();

    fireEvent.click(screen.getByRole('button', {name: 'Submit'}));

    expect(await screen.findByRole('status')).toHaveTextContent('Your review has been posted.');
    expect(window.localStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it('keeps the data and shows the alert when the server rejects the review', async () => {
    renderReviewForm();

    testStore.mock.onPost(`/comments/${OFFER_ID}`).reply(400);

    fillValidForm();
    fireEvent.click(screen.getByRole('button', {name: 'Submit'}));

    // Автомат H8 показывает своё сообщение сбоя (не текст сервера).
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something went wrong while sending your review.',
    );
    // Данные не теряются: повторная отправка возможна без повторного ввода.
    expect(screen.getByLabelText('Review text')).toHaveValue(VALID_TEXT);
    expect(screen.getByRole('radio', {name: 'good'})).toBeChecked();
    expect(screen.getByRole('button', {name: 'Submit'})).toBeEnabled();

    // Повтор с удачей: форма восстанавливается после ошибки.
    testStore.mock.onPost(`/comments/${OFFER_ID}`).reply(201, makePostedReview());
    fireEvent.click(screen.getByRole('button', {name: 'Submit'}));

    expect(await screen.findByRole('status')).toHaveTextContent('Your review has been posted.');
  });

  it('picks up a draft written from another tab without writing back', () => {
    renderReviewForm();

    const externalDraft = JSON.stringify({rating: 5, text: 'Typed in another tab.'});

    // «Вторая вкладка» записала черновик: событие storage доезжает до этой.
    window.localStorage.setItem(DRAFT_KEY, externalDraft);
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', {key: DRAFT_KEY}));
    });

    expect(screen.getByRole('radio', {name: 'perfect'})).toBeChecked();
    expect(screen.getByLabelText('Review text')).toHaveValue('Typed in another tab.');

    // Обратной записи нет: в хранилище ровно то, что положила «вторая вкладка».
    expect(window.localStorage.getItem(DRAFT_KEY)).toBe(externalDraft);
  });

  it('clears the fields when another tab removes the draft key', () => {
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify({rating: 4, text: 'Restored draft.'}));

    renderReviewForm();
    expect(screen.getByRole('radio', {name: 'good'})).toBeChecked();
    expect(screen.getByLabelText('Review text')).toHaveValue('Restored draft.');

    // «Вторая вкладка» отправила отзыв и удалила черновик.
    window.localStorage.removeItem(DRAFT_KEY);
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', {key: DRAFT_KEY}));
    });

    expect(screen.getByRole('radio', {name: 'good'})).not.toBeChecked();
    expect(screen.getByLabelText('Review text')).toHaveValue('');

    // Ключ не ожил обратно: синхронизация только читает черновик.
    expect(window.localStorage.getItem(DRAFT_KEY)).toBeNull();
  });
});
