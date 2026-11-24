import {useId} from 'react';
import {useActionState} from 'react';
import {useFormStatus} from 'react-dom';
import {useEffect, useRef} from 'react';
import {postReview} from '@/app/store';
import {useAppDispatch} from '@/app/store/hooks';
import {useReviewForm} from '@/hooks/use-review-form/use-review-form';
import {MIN_REVIEW_TEXT_LENGTH} from '@/hooks/use-review-form/review-form-reducer';

// Форма отзыва (H8) из вёрстки (markup/offer.html): оценка звёздами,
// текст с подсказкой и кнопка Submit. Компонент рассчитан на монтирование
// под конкретный offerId (key у потребителя): при смене предложения форма
// перечитывает чужой черновик.
//
// Этап 7: отправка идёт настоящим запросом POST /comments/{offerId} через
// thunk Redux.
//
// M2 (React 19.0): отправка переведена на <form action> + useActionState.
// Владение состоянием разделилось честно:
//   - автомат H8 (useReducer, контракт закреплён тестами и не меняется)
//     владеет редактированием, черновиком (H6), валидацией и блокировкой.
//     Он запускается СИНХРОННО в событии onSubmit: его «submitting»
//     коммитится сразу (событие - не переход), блокируя поля и гася
//     двойной клик реф-меткой до перерисовки - такое React-овскими
//     средствами не получить;
//   - <form action> + useActionState - конвейер: действие не отправляет
//     ничего во второй раз, а ждёт ТОТ ЖЕ запрос, который запустил
//     автомат, и возвращает его исход. isPending накрывает ровно время
//     полёта; результат действия (posted) показывает сообщение об
//     успехе, пока автомат в состоянии успеха;
//   - кнопка Submit - отдельный компонент: статус отправки она узнаёт
//     через useFormStatus, ей ничего не передают.
// default НЕ предотвращается в onSubmit: React зовёт действие формы
// сразу после события.

const RATING_OPTIONS = [1, 2, 3, 4, 5] as const;

const RATING_LABELS: Record<number, string> = {
  1: 'terribly',
  2: 'badly',
  3: 'not bad',
  4: 'good',
  5: 'perfect',
};

interface ReviewFormProps {
  offerId: string;
}

// Результат действия отправки: дошёл ли отзыв до сервера.
interface ReviewSubmitResult {
  posted: boolean;
}

const INITIAL_REVIEW_SUBMIT_RESULT: ReviewSubmitResult = {posted: false};

// Кнопка отправки (M2): узнаёт о статусе через useFormStatus - контекст
// ближайшей <form action>, в которую она вмонтирована. isPending не
// хранится вручную и не передаётся пропсами.
function SubmitButton({isDisabled}: {isDisabled: boolean}) {
  const {pending} = useFormStatus();

  return (
    <button className="button review-form__submit" type="submit" disabled={isDisabled || pending}>
      {pending ? 'Submitting…' : 'Submit'}
    </button>
  );
}

export function ReviewForm({offerId}: ReviewFormProps) {
  const dispatch = useAppDispatch();

  // Значения для отправки читаются из ref: функция-аргумент объявлена до
  // вызова хука (это его параметр), а свежие rating/text появляются в его
  // результате. Эффект после каждого рендера обновляет ref - к моменту
  // отправки значения там уже последние.
  const formValuesRef = useRef({rating: 0, text: ''});

  // Тот самый запрос, который запускает автомат: действие формы ждёт его,
  // не отправляя второй POST. Активность - чтобы невалидная попытка
  // (Enter в поле) не «успешничала» по чужому запросу.
  const inFlightRequestRef = useRef<Promise<void> | null>(null);
  const hasActiveSubmissionRef = useRef(false);

  // Отправка через thunk Redux (этап 7): POST /comments/{offerId}.
  // Функция объявлена без useCallback сознательно: свежая версия на
  // каждом рендере доезжает до хука через зависимости его submit.
  async function submitReviewToServer(): Promise<void> {
    const {rating, text} = formValuesRef.current;
    // unwrap() отклоняется при сбое сервера - его покажет catch автомата
    // H8. Сам отзыв форме не нужен: в список на странице его добавит срез
    // offer по fulfilled-действию thunk-а.
    const request: Promise<void> = dispatch(
      postReview({offerId, comment: text, rating}),
    ).unwrap().then(() => undefined);

    inFlightRequestRef.current = request;
    hasActiveSubmissionRef.current = true;
    await request;
  }

  const form = useReviewForm(offerId, submitReviewToServer);

  useEffect(() => {
    formValuesRef.current = {rating: form.rating, text: form.text};
  });

  // Действие формы (M2): эстафета после onSubmit. Автомат уже отправил и
  // держит блокировку; действие ждёт тот же запрос и отвечает исходом.
  async function submitReviewAction(
    previousResult: ReviewSubmitResult,
  ): Promise<ReviewSubmitResult> {
    if (!hasActiveSubmissionRef.current) {
      // Ничего не отправляли (невалидная попытка) - статус не меняем.
      return previousResult;
    }

    try {
      await inFlightRequestRef.current;
      hasActiveSubmissionRef.current = false;

      return {posted: true};
    } catch {
      // Ошибку показывает автомат H8 (его контракт) - действие лишь
      // фиксирует, что отзывы на сервере нет.
      hasActiveSubmissionRef.current = false;

      return {posted: false};
    }
  }

  const [submitResult, reviewFormAction] = useActionState(
    submitReviewAction,
    INITIAL_REVIEW_SUBMIT_RESULT,
  );

  const ratingGroupId = useId();
  const isSubmitting = form.status === 'submitting';

  // Событие submit: синхронный запуск автомата (default не предотвращаем -
  // после события React зовёт действие формы). Автомат сам гасит повторный
  // вызов во время полёта.
  function handleFormSubmit(_event: React.SyntheticEvent<HTMLFormElement>) {
    const canSubmit =
      (form.status === 'editing' || form.status === 'error') && form.isValid;

    if (canSubmit) {
      form.submit();
    }
  }

  // После завершения действия React сбрасывает форму. Все поля здесь
  // управляемые - очистку делает автомат H8 (успех), а при ошибке он
  // сохраняет данные; нативный сброс дополнительно стирает DOM-свойство
  // checked радио-группы, которое React потом не восстанавливает. Сброс
  // отменяем: управляемое состояние и так единственный источник правды.
  function handleFormReset(event: React.SyntheticEvent<HTMLFormElement>) {
    // Событие reset отменяется целиком; локальных переменных не нужно.
    event.preventDefault();
  }

  function handleRatingChange(event: React.ChangeEvent<HTMLInputElement>) {
    const nextRating = Number(event.currentTarget.value);

    form.setRating(Number.isInteger(nextRating) ? nextRating : 0);
  }

  return (
    <form
      className="review-form"
      action={reviewFormAction}
      onSubmit={handleFormSubmit}
      onReset={handleFormReset}
      noValidate
      aria-busy={isSubmitting}
    >
      <h3 className="review-form__title">Your review</h3>

      <fieldset className="rating-input" disabled={isSubmitting}>
        <legend className="rating-input__legend">Your rating</legend>
        <div className="rating-input__stars">
          {RATING_OPTIONS.map((option) => {
            const optionId = `${ratingGroupId}-${String(option)}`;

            return (
              <label className="rating-input__star" key={option} htmlFor={optionId}>
                <input
                  className="rating-input__control"
                  type="radio"
                  id={optionId}
                  name={`${ratingGroupId}-rating`}
                  value={option}
                  checked={form.rating === option}
                  onChange={handleRatingChange}
                  disabled={isSubmitting}
                />
                <svg aria-hidden="true"><use href="#icon-star" /></svg>
                <span className="visually-hidden">{RATING_LABELS[option]}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <label className="visually-hidden" htmlFor="review-text">Review text</label>
      <textarea
        className="field review-form__textarea"
        id="review-text"
        name="review"
        rows={5}
        minLength={MIN_REVIEW_TEXT_LENGTH}
        maxLength={300}
        placeholder="Tell how was your stay, what you like and what can be improved"
        aria-describedby="review-hint"
        value={form.text}
        disabled={isSubmitting}
        onChange={(event) => {
          form.setText(event.currentTarget.value);
        }}
      />

      <div className="review-form__footer">
        <p className="review-form__hint" id="review-hint">
          To submit review please make sure to set rating and describe your stay with at least{' '}
          <b>{String(MIN_REVIEW_TEXT_LENGTH)} characters</b>.
        </p>
        {form.status === 'error' && form.error !== null ? (
          <p className="form-error" role="alert">{form.error}</p>
        ) : null}
        {submitResult.posted && form.status === 'success' ? (
          <p className="review-form__hint" role="status">Your review has been posted.</p>
        ) : null}
        <SubmitButton isDisabled={!form.isValid} />
      </div>
    </form>
  );
}
