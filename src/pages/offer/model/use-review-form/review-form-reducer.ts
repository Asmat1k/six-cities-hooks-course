export type ReviewFormStatus = 'editing' | 'submitting' | 'success' | 'error';

export interface ReviewFormState {
  status: ReviewFormStatus;
  rating: number;
  text: string;
  error: string | null;
}

export type ReviewFormAction =
  | {type: 'SET_RATING'; rating: number}
  | {type: 'SET_TEXT'; text: string}
  | {type: 'SYNC_DRAFT'; rating: number; text: string}
  | {type: 'SUBMIT'}
  | {type: 'SUBMIT_SUCCESS'}
  | {type: 'SUBMIT_FAILURE'; error: string};

export const INITIAL_REVIEW_FORM_STATE: ReviewFormState = {
  status: 'editing',
  rating: 0,
  text: '',
  error: null,
};

export const MIN_REVIEW_TEXT_LENGTH = 50;
export const MAX_REVIEW_TEXT_LENGTH = 300;

export function isReviewFormValid(state: ReviewFormState): boolean {
  const isRatingValid = Number.isInteger(state.rating) && state.rating >= 1 && state.rating <= 5;
  const textLength = state.text.trim().length;
  const isTextValid =
    textLength >= MIN_REVIEW_TEXT_LENGTH && textLength <= MAX_REVIEW_TEXT_LENGTH;

  return isRatingValid && isTextValid;
}

export function reviewFormReducer(
  state: ReviewFormState,
  action: ReviewFormAction,
): ReviewFormState {
  switch (action.type) {
    case 'SET_RATING': {
      if (state.status === 'submitting') {
        return state;
      }

      return {...state, status: 'editing', rating: action.rating, error: null};
    }

    case 'SET_TEXT': {
      if (state.status === 'submitting') {
        return state;
      }

      return {...state, status: 'editing', text: action.text, error: null};
    }

    case 'SYNC_DRAFT': {
      if (state.status === 'submitting') {
        return state;
      }

      return {
        ...state,
        status: 'editing',
        rating: action.rating,
        text: action.text,
        error: null,
      };
    }

    case 'SUBMIT': {
      const canSubmit = state.status === 'editing' || state.status === 'error';

      if (!canSubmit || !isReviewFormValid(state)) {
        return state;
      }

      return {...state, status: 'submitting', error: null};
    }

    case 'SUBMIT_SUCCESS': {
      if (state.status !== 'submitting') {
        return state;
      }

      return {status: 'success', rating: 0, text: '', error: null};
    }

    case 'SUBMIT_FAILURE': {
      if (state.status !== 'submitting') {
        return state;
      }

      return {...state, status: 'error', error: action.error};
    }

    default: {
      return state;
    }
  }
}
