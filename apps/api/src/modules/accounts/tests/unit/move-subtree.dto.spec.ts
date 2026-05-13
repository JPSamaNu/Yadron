/**
 * Unit tests for {@link MoveSubtreeDto} (task 15.4).
 */

import { describe, expect, it } from 'vitest';

import { ValidationError } from '../../../../errors/domain-error';
import { MoveSubtreeDto } from '../../dto/move-subtree.dto';

describe('MoveSubtreeDto.parse', () => {
  it('accepts a UUID newParentAccountId', () => {
    const uuid = '11111111-1111-4111-8111-111111111111';
    const out = MoveSubtreeDto.parse({ newParentAccountId: uuid });
    expect(out).toEqual({ newParentAccountId: uuid });
  });

  it('rejects a missing newParentAccountId', () => {
    expect(() => MoveSubtreeDto.parse({})).toThrow(ValidationError);
  });

  it('rejects a non-UUID newParentAccountId', () => {
    expect(() =>
      MoveSubtreeDto.parse({ newParentAccountId: 'not-a-uuid' }),
    ).toThrow(ValidationError);
  });
});
