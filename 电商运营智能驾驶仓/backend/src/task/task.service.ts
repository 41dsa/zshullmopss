import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RequestUser } from '../auth/jwt.strategy';
import { OpsTask } from './entities/ops-task.entity';

/** 业务日切时区（今日任务按此时区取自然日） */
export const TASK_BUSINESS_TIMEZONE = 'Asia/Shanghai';

export interface OpsTaskStepView {
  id: number;
  taskId: number;
  stepOrder: number;
  stepContent: string;
  isDone: boolean;
}

export interface OpsTaskView {
  id: number;
  title: string;
  description: string | null;
  source: string;
  priority: string;
  status: string;
  assigneeId: number | null;
  dueAt: string | null;
  progressPercent: number;
  productId: number | null;
  diagnosisReportId: number | null;
  aiSessionId: number | null;
  steps: OpsTaskStepView[];
}

@Injectable()
export class TaskService {
  constructor(
    @InjectRepository(OpsTask)
    private readonly taskRepository: Repository<OpsTask>,
  ) {}

  /**
   * 首页今日任务：老板空列表；运营仅自己；主管/管理员看团队。
   * 「今日」= 业务时区自然日截止前（含逾期）且未完成。
   */
  async listTodayTasks(user: RequestUser): Promise<{ list: OpsTaskView[] }> {
    if (user.roleCodes.includes('boss') && !canSeeOpsTasks(user.roleCodes)) {
      return { list: [] };
    }

    const { dayEndUtc } = businessDayBoundsUtc(new Date(), TASK_BUSINESS_TIMEZONE);
    const qb = this.taskRepository
      .createQueryBuilder('task')
      .leftJoinAndSelect('task.steps', 'step')
      .where('task.status <> :done', { done: 'done' })
      .andWhere('task.due_at IS NOT NULL')
      .andWhere('task.due_at < :dayEndUtc', { dayEndUtc })
      .addOrderBy('step.step_order', 'ASC');

    if (isSelfOnlyOperator(user.roleCodes)) {
      qb.andWhere('task.assignee_id = :assigneeId', { assigneeId: user.id });
    }

    const rows = await qb.getMany();
    const list = rows.map(toTaskView).sort(compareTodayTasks);
    return { list };
  }
}

/** boss 纯角色不看任务；带运营/主管/管理员角色则按对应范围 */
function canSeeOpsTasks(roleCodes: string[]): boolean {
  return (
    roleCodes.includes('ops_lead') ||
    roleCodes.includes('admin') ||
    roleCodes.includes('operator')
  );
}

function isSelfOnlyOperator(roleCodes: string[]): boolean {
  const isOperator = roleCodes.includes('operator');
  const isLeadOrAdmin = roleCodes.includes('ops_lead') || roleCodes.includes('admin');
  return isOperator && !isLeadOrAdmin;
}

function compareTodayTasks(left: OpsTaskView, right: OpsTaskView): number {
  const priorityRank = (value: string) => {
    if (value === 'high') return 0;
    if (value === 'medium') return 1;
    return 2;
  };
  const byPriority = priorityRank(left.priority) - priorityRank(right.priority);
  if (byPriority !== 0) return byPriority;
  const leftDue = left.dueAt ?? '';
  const rightDue = right.dueAt ?? '';
  return leftDue.localeCompare(rightDue);
}

function toTaskView(task: OpsTask): OpsTaskView {
  const steps = [...(task.steps ?? [])].sort((a, b) => a.stepOrder - b.stepOrder);
  return {
    id: Number(task.id),
    title: task.title,
    description: task.description,
    source: task.source,
    priority: task.priority,
    status: task.status,
    assigneeId: task.assigneeId == null ? null : Number(task.assigneeId),
    dueAt: task.dueAt ? task.dueAt.toISOString() : null,
    progressPercent: task.progressPercent,
    productId: task.productId == null ? null : Number(task.productId),
    diagnosisReportId:
      task.diagnosisReportId == null ? null : Number(task.diagnosisReportId),
    aiSessionId: task.aiSessionId == null ? null : Number(task.aiSessionId),
    steps: steps.map((step) => ({
      id: Number(step.id),
      taskId: Number(step.taskId),
      stepOrder: step.stepOrder,
      stepContent: step.stepContent,
      isDone: step.isDone,
    })),
  };
}

/** 返回业务时区「当天」对应的 UTC 起止（半开区间 [start, end)） */
export function businessDayBoundsUtc(
  now: Date,
  timeZone: string,
): { dayStartUtc: Date; dayEndUtc: Date } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const year = Number(parts.find((part) => part.type === 'year')?.value);
  const month = Number(parts.find((part) => part.type === 'month')?.value);
  const day = Number(parts.find((part) => part.type === 'day')?.value);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    throw new Error('invalid business day parts');
  }

  const dayStartUtc = zonedMidnightToUtc(year, month, day, timeZone);
  const next = addCalendarDays(year, month, day, 1);
  const dayEndUtc = zonedMidnightToUtc(next.year, next.month, next.day, timeZone);
  return { dayStartUtc, dayEndUtc };
}

function addCalendarDays(
  year: number,
  month: number,
  day: number,
  delta: number,
): { year: number; month: number; day: number } {
  const utc = new Date(Date.UTC(year, month - 1, day + delta));
  return {
    year: utc.getUTCFullYear(),
    month: utc.getUTCMonth() + 1,
    day: utc.getUTCDate(),
  };
}

function zonedMidnightToUtc(
  year: number,
  month: number,
  day: number,
  timeZone: string,
): Date {
  let guess = new Date(Date.UTC(year, month - 1, day, 0, 0, 0));
  for (let i = 0; i < 3; i += 1) {
    const asZoned = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(guess);
    const zY = Number(asZoned.find((p) => p.type === 'year')?.value);
    const zM = Number(asZoned.find((p) => p.type === 'month')?.value);
    const zD = Number(asZoned.find((p) => p.type === 'day')?.value);
    const zH = Number(asZoned.find((p) => p.type === 'hour')?.value);
    const zMin = Number(asZoned.find((p) => p.type === 'minute')?.value);
    const zS = Number(asZoned.find((p) => p.type === 'second')?.value);
    const desired = Date.UTC(year, month - 1, day, 0, 0, 0);
    const actual = Date.UTC(zY, zM - 1, zD, zH, zMin, zS);
    guess = new Date(guess.getTime() + (desired - actual));
  }
  return guess;
}
