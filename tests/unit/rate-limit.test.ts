import { describe, expect, test } from 'vitest';
import { FixedWindowRateLimiter } from '@core/rateLimit';
import { createInitialState } from '@core/state';
import { AppError } from '@core/errors';

describe('fixed window rate limiter', () => {
  test('rejects with RATE_LIMITED when threshold is exceeded', () => {
    const limiter = new FixedWindowRateLimiter(createInitialState());
    const rule = [{ id: 'test.limit', windowSeconds: 60, max: 2 }] as const;

    limiter.consume('user-1', rule, 1);
    limiter.consume('user-1', rule, 2);

    let error: unknown;
    try {
      limiter.consume('user-1', rule, 3);
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(AppError);
    const appError = error as AppError;
    expect(appError.code).toBe('RATE_LIMITED');
    expect(appError.details.retry_after_seconds).toBeGreaterThan(0);
  });
});
