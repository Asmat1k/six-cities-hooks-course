import {useCallback, useEffect, useReducer, useRef} from 'react';
import {usePersistentState} from '@/shared/lib/use-persistent-state/use-persistent-state';
import {STORAGE_PREFIX} from '@/shared/config/variant/variant';
import {
  isReviewFormValid,
  reviewFormReducer,
  type ReviewFormAction,
  type ReviewFormState,
  type ReviewFormStatus,
} from './review-form-reducer';

export interface ReviewDraft {
  rating: number;
  text: string;
}

export const EMPTY_REVIEW_DRAFT: ReviewDraft = {rating: 0, text: ''};

export function isReviewDraft(value: unknown): value is ReviewDraft {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  if (!('rating' in value) || !('text' in value)) {
    return false;
  }

  return typeof value.rating === 'number' && typeof value.text === 'string';
}

export const SUBMIT_STUB_DELAY_MS = 1000;

export function submitReviewStub(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(() => {
      resolve();
    }, SUBMIT_STUB_DELAY_MS);
  });
}

export type SubmitReview = (values: ReviewDraft) => Promise<void>;

export interface UseReviewFormResult {
  rating: number;
  text: string;
  status: ReviewFormStatus;
  error: string | null;
  isValid: boolean;
  setRating: (rating: number) => void;
  setText: (text: string) => void;
  submit: () => Promise<boolean>;
}

function draftToState(draft: ReviewDraft): ReviewFormState {
  return {
    status: 'editing',
    rating: draft.rating,
    text: draft.text,
    error: null,
  };
}

export function useReviewForm(offerId: string, submitReview: SubmitReview = submitReviewStub): UseReviewFormResult {
  const draftKey = `${STORAGE_PREFIX}-draft-${offerId}`;
  const [draft, setDraft, removeDraft] = usePersistentState<ReviewDraft>(
    draftKey,
    EMPTY_REVIEW_DRAFT,
    isReviewDraft,
  );

  const [state, dispatch] = useReducer(reviewFormReducer, draft, draftToState);

  const isSubmittingRef = useRef(false);

  const isLocalEditRef = useRef(false);
  const isDraftRemovalRef = useRef(false);

  function applyLocalEdit(action: ReviewFormAction) {
    const next = reviewFormReducer(state, action);

    if (next === state) {
      return;
    }

    isLocalEditRef.current = true;
    dispatch(action);
  }

  useEffect(() => {
    if (isLocalEditRef.current) {
      return;
    }

    if (isDraftRemovalRef.current) {
      isDraftRemovalRef.current = false;
      return;
    }

    if (draft.rating === state.rating && draft.text === state.text) {
      return;
    }

    dispatch({type: 'SYNC_DRAFT', rating: draft.rating, text: draft.text});
  }, [draft, state]);

  useEffect(() => {
    if (!isLocalEditRef.current) {
      return;
    }

    isLocalEditRef.current = false;
    setDraft({rating: state.rating, text: state.text});
  }, [state, setDraft]);

  const submit = useCallback((): Promise<boolean> => {
    if (isSubmittingRef.current) {
      return Promise.resolve(false);
    }

    const canSubmit = state.status === 'editing' || state.status === 'error';

    if (!canSubmit || !isReviewFormValid(state)) {
      return Promise.resolve(false);
    }

    isSubmittingRef.current = true;
    dispatch({type: 'SUBMIT'});

    return submitReview({rating: state.rating, text: state.text.trim()})
      .then(() => {
        isSubmittingRef.current = false;
        isDraftRemovalRef.current = true;
        removeDraft();
        dispatch({type: 'SUBMIT_SUCCESS'});

        return true;
      })
      .catch(() => {
        isSubmittingRef.current = false;
        dispatch({type: 'SUBMIT_FAILURE', error: 'Something went wrong while sending your review. Please try again.'});

        return false;
      });
  }, [state, submitReview, removeDraft]);

  return {
    rating: state.rating,
    text: state.text,
    status: state.status,
    error: state.error,
    isValid: isReviewFormValid(state),
    setRating: (rating: number) => {
      applyLocalEdit({type: 'SET_RATING', rating});
    },
    setText: (text: string) => {
      applyLocalEdit({type: 'SET_TEXT', text});
    },
    submit,
  };
}
