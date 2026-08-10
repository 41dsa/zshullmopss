import { BadRequestException } from '@nestjs/common';

export type TaskStatus = 'todo' | 'in_progress' | 'pending_review' | 'done';

/** MVP 合法流转：todo → in_progress → pending_review → done；驳回回 in_progress（主管审批用） */
const ALLOWED_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  todo: ['in_progress'],
  in_progress: ['pending_review'],
  pending_review: ['done', 'in_progress'],
  done: [],
};

export function assertValidStatusTransition(from: string, to: string): void {
  if (from === to) {
    return;
  }
  const allowed = ALLOWED_TRANSITIONS[from as TaskStatus];
  if (!allowed || !allowed.includes(to as TaskStatus)) {
    throw new BadRequestException(`非法状态流转：${from} → ${to}`);
  }
}

/**
 * 进入待审核：有步骤时必须全部完成；无步骤时允许直接提交。
 * 与「勾选步骤驱动 pending_review」一致，禁止未完成却拖入待审核。
 */
export function assertCanEnterPendingReview(
  toStatus: string,
  steps: Array<{ isDone: boolean }>,
): void {
  if (toStatus !== 'pending_review') {
    return;
  }
  if (steps.length === 0) {
    return;
  }
  const progressPercent = calcProgressPercent(steps);
  if (progressPercent < 100) {
    throw new BadRequestException('请先完成全部步骤后再提交审核');
  }
}

export function isTaskStatus(value: string): value is TaskStatus {
  return value === 'todo' || value === 'in_progress' || value === 'pending_review' || value === 'done';
}

/** 步骤完成进度 0–100；无步骤时按任务是否 done */
export function calcProgressPercent(
  steps: Array<{ isDone: boolean }>,
  taskStatus?: string,
): number {
  if (steps.length === 0) {
    return taskStatus === 'done' ? 100 : 0;
  }
  const doneCount = steps.filter((step) => step.isDone).length;
  return Math.round((doneCount / steps.length) * 100);
}

/**
 * 根据步骤进度推导建议状态（不越过 pending_review；done 需审批）。
 * - 有进度且仍为 todo → in_progress
 * - 全部完成且未进审核/完成 → pending_review
 */
export function deriveStatusFromProgress(
  currentStatus: string,
  progressPercent: number,
): string {
  if (currentStatus === 'done' || currentStatus === 'pending_review') {
    return currentStatus;
  }
  if (progressPercent >= 100) {
    return 'pending_review';
  }
  if (progressPercent > 0 && currentStatus === 'todo') {
    return 'in_progress';
  }
  return currentStatus;
}
