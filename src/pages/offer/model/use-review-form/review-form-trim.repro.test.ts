import {describe, expect, it} from 'vitest';
import {
  isReviewFormValid,
  reviewFormReducer,
  type ReviewFormState,
} from './review-form-reducer';

const padded49 = `${' '.repeat(3)}${'A'.repeat(49)}${' '.repeat(2)}`;
const padded50 = `${' '.repeat(5)}${'A'.repeat(50)} `;
const trimmed300Padded = `${'A'.repeat(300)}${' '.repeat(6)}`;
const trimmed301Padded = `${' '.repeat(4)}${'A'.repeat(301)}`;

const editing = (text: string): ReviewFormState => ({
  status: 'editing',
  rating: 5,
  text,
  error: null,
});

describe('acceptance #1: review length rules use trimmed text', () => {
  it('rejects text whose trimmed length is 49 even when raw is longer', () => {
    expect(isReviewFormValid(editing(padded49))).toBe(false);
  });

  it('accepts text whose trimmed length is exactly 50 with surrounding spaces', () => {
    expect(isReviewFormValid(editing(padded50))).toBe(true);
  });

  it('accepts text whose trimmed length is exactly 300 with trailing spaces', () => {
    expect(trimmed300Padded.trim()).toHaveLength(300);
    expect(isReviewFormValid(editing(trimmed300Padded))).toBe(true);
  });

  it('rejects text whose trimmed length is 301 even with leading spaces', () => {
    expect(trimmed301Padded.trim()).toHaveLength(301);
    expect(isReviewFormValid(editing(trimmed301Padded))).toBe(false);
  });

  it('SUBMIT follows the same trimmed rule', () => {
    const submitting = reviewFormReducer(editing(padded50), {type: 'SUBMIT'});
    expect(submitting.status).toBe('submitting');

    const ignored = reviewFormReducer(editing(padded49), {type: 'SUBMIT'});
    expect(ignored.status).toBe('editing');

    const overLong = reviewFormReducer(editing(trimmed301Padded), {type: 'SUBMIT'});
    expect(overLong.status).toBe('editing');
  });
});
