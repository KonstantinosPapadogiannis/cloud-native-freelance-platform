import { describe, expect, test } from 'vitest';
import { ApiError } from '@/api/ApiError';
import el from '@/i18n/el';
import { thrownMessage } from '@/i18n/errors';

describe('thrownMessage', () => {
  test('uses the message of an ApiError', () => {
    expect(thrownMessage(new ApiError('Το όνομα υπάρχει ήδη.', 409, 'DISPLAY_NAME_TAKEN', null))).toBe(
      'Το όνομα υπάρχει ήδη.',
    );
  });

  test.each([['text'], [undefined], [null], [new Error('')]])('falls back to the generic text for %p', (thrown) => {
    expect(thrownMessage(thrown)).toBe(el.errors.unknown);
  });
});
