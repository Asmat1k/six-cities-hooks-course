import {useActionState, useId} from 'react';
import {useFormStatus} from 'react-dom';
import {postReview} from '@/entities/offer';
import {useApiDispatch} from '@/shared/lib/use-api-dispatch';
import {useReviewForm} from '../../model/use-review-form/use-review-form';
import {MIN_REVIEW_TEXT_LENGTH} from '../../model/use-review-form/review-form-reducer';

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

interface ReviewSubmitResult {
  submitted: boolean;
}

const INITIAL_REVIEW_SUBMIT_RESULT: ReviewSubmitResult = {submitted: false};

function SubmitButton({isDisabled}: {isDisabled: boolean}) {
  const {pending} = useFormStatus();

  return (
    <button className="button review-form__submit" type="submit" disabled={isDisabled || pending}>
      {pending ? 'Submitting…' : 'Submit'}
    </button>
  );
}

export function ReviewForm({offerId}: ReviewFormProps) {
  const dispatch = useApiDispatch();

  const form = useReviewForm(offerId, async ({rating, text}) => {
    await dispatch(postReview({offerId, comment: text, rating})).unwrap();
  });

  async function submitReviewAction(
    previousResult: ReviewSubmitResult,
  ): Promise<ReviewSubmitResult> {
    await form.submit();

    return previousResult;
  }

  const [, reviewFormAction, isActionPending] = useActionState(
    submitReviewAction,
    INITIAL_REVIEW_SUBMIT_RESULT,
  );

  const ratingGroupId = useId();
  const isSubmitting = isActionPending || form.status === 'submitting';

  function handleFormReset(event: React.SyntheticEvent<HTMLFormElement>) {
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
        {form.status === 'success' ? (
          <p className="review-form__hint" role="status">Your review has been posted.</p>
        ) : null}
        <SubmitButton isDisabled={!form.isValid} />
      </div>
    </form>
  );
}
