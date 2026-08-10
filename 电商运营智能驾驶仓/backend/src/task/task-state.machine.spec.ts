import { BadRequestException } from '@nestjs/common';
import {
  assertCanEnterPendingReview,
  assertValidStatusTransition,
  calcProgressPercent,
  deriveStatusFromProgress,
} from './task-state.machine';

describe('task-state.machine', () => {
  it('calculates progress percent from steps', () => {
    expect(calcProgressPercent([])).toBe(0);
    expect(calcProgressPercent([], 'done')).toBe(100);
    expect(
      calcProgressPercent([{ isDone: true }, { isDone: false }, { isDone: false }]),
    ).toBe(33);
    expect(calcProgressPercent([{ isDone: true }, { isDone: true }])).toBe(100);
  });

  it('derives in_progress and pending_review from progress', () => {
    expect(deriveStatusFromProgress('todo', 50)).toBe('in_progress');
    expect(deriveStatusFromProgress('todo', 100)).toBe('pending_review');
    expect(deriveStatusFromProgress('in_progress', 100)).toBe('pending_review');
    expect(deriveStatusFromProgress('pending_review', 100)).toBe('pending_review');
    expect(deriveStatusFromProgress('done', 100)).toBe('done');
    expect(deriveStatusFromProgress('todo', 0)).toBe('todo');
  });

  it('allows legal transitions and rejects illegal ones', () => {
    expect(() => assertValidStatusTransition('todo', 'in_progress')).not.toThrow();
    expect(() => assertValidStatusTransition('in_progress', 'pending_review')).not.toThrow();
    expect(() => assertValidStatusTransition('pending_review', 'done')).not.toThrow();
    expect(() => assertValidStatusTransition('pending_review', 'in_progress')).not.toThrow();
    expect(() => assertValidStatusTransition('todo', 'pending_review')).toThrow(
      BadRequestException,
    );
    expect(() => assertValidStatusTransition('todo', 'done')).toThrow(BadRequestException);
    expect(() => assertValidStatusTransition('done', 'todo')).toThrow(BadRequestException);
  });

  it('rejects pending_review when steps are incomplete', () => {
    expect(() =>
      assertCanEnterPendingReview('pending_review', [{ isDone: false }, { isDone: false }]),
    ).toThrow(BadRequestException);
    expect(() =>
      assertCanEnterPendingReview('pending_review', [{ isDone: true }, { isDone: false }]),
    ).toThrow(BadRequestException);
    expect(() =>
      assertCanEnterPendingReview('pending_review', [{ isDone: true }, { isDone: true }]),
    ).not.toThrow();
    expect(() => assertCanEnterPendingReview('pending_review', [])).not.toThrow();
    expect(() =>
      assertCanEnterPendingReview('in_progress', [{ isDone: false }]),
    ).not.toThrow();
  });
});
