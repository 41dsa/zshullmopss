import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository, SelectQueryBuilder } from 'typeorm';
import { RequestUser } from '../auth/jwt.strategy';
import { AuditLog } from './entities/audit-log.entity';
import { OpsTaskApproval } from './entities/ops-task-approval.entity';
import { OpsTaskStep } from './entities/ops-task-step.entity';
import { OpsTask } from './entities/ops-task.entity';
import { TaskApprovalService } from './task-approval.service';
import {
  assertCanEnterPendingReview,
  assertValidStatusTransition,
  calcProgressPercent,
  deriveStatusFromProgress,
} from './task-state.machine';

/** 业务日切时区（今日任务按此时区取自然日） */
export const TASK_BUSINESS_TIMEZONE = 'Asia/Shanghai';

export interface OpsTaskStepView {
  id: number;
  taskId: number;
  stepOrder: number;
  stepContent: string;
  isDone: boolean;
}

export interface OpsTaskApprovalView {
  id: number;
  stepOrder: number;
  approverId: number | null;
  roleHint: string | null;
  status: string;
  comment: string | null;
  actedBy: number | null;
  actedAt: string | null;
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
  optimizationPlanId: number | null;
  approverId: number | null;
  rejectReason: string | null;
  reviewEnteredAt: string | null;
  approvalStep: number;
  approvalEscalated: boolean;
  approvals: OpsTaskApprovalView[];
  steps: OpsTaskStepView[];
}

export interface TaskStatsView {
  todo: number;
  inProgress: number;
  pendingReview: number;
  done: number;
}

@Injectable()
export class TaskService {
  constructor(
    @InjectRepository(OpsTask)
    private readonly taskRepository: Repository<OpsTask>,
    private readonly dataSource: DataSource,
    private readonly taskApprovalService: TaskApprovalService,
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

    applyVisibilityFilter(qb, user);

    const rows = await qb.getMany();
    const list = (await this.toTaskViews(rows)).sort(compareTodayTasks);
    return { list };
  }

  async listTasks(
    user: RequestUser,
    params: {
      status?: string;
      source?: string;
      assigneeId?: number;
      page: number;
      pageSize: number;
    },
  ): Promise<{ list: OpsTaskView[]; total: number }> {
    assertCanAccessTasks(user);

    const page = Math.max(1, params.page);
    const pageSize = Math.min(100, Math.max(1, params.pageSize));

    const idQb = this.taskRepository.createQueryBuilder('task').select('task.id', 'id');
    applyListFilters(idQb, user, params);
    const total = await idQb.getCount();

    const idRows = await idQb
      .orderBy('task.updated_at', 'DESC')
      .addOrderBy('task.id', 'DESC')
      .offset((page - 1) * pageSize)
      .limit(pageSize)
      .getRawMany<{ id: string }>();
    const ids = idRows.map((row) => row.id);
    if (ids.length === 0) {
      return { list: [], total };
    }

    const rows = await this.taskRepository.find({
      where: { id: In(ids) },
      relations: { steps: true },
    });
    const order = new Map(ids.map((id, index) => [id, index]));
    rows.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
    return { list: await this.toTaskViews(rows), total };
  }

  async getTaskStats(
    user: RequestUser,
    scope: 'self' | 'team' = 'self',
  ): Promise<TaskStatsView> {
    assertCanAccessTasks(user);

    const effectiveScope =
      scope === 'team' && (user.roleCodes.includes('ops_lead') || user.roleCodes.includes('admin'))
        ? 'team'
        : 'self';

    const qb = this.taskRepository
      .createQueryBuilder('task')
      .select('task.status', 'status')
      .addSelect('COUNT(*)', 'cnt')
      .groupBy('task.status');

    if (effectiveScope === 'self' || isSelfOnlyOperator(user.roleCodes)) {
      qb.where('task.assignee_id = :assigneeId', { assigneeId: user.id });
    }

    const rows = await qb.getRawMany<{ status: string; cnt: string }>();
    const stats: TaskStatsView = {
      todo: 0,
      inProgress: 0,
      pendingReview: 0,
      done: 0,
    };
    for (const row of rows) {
      const count = Number(row.cnt);
      if (row.status === 'todo') stats.todo = count;
      else if (row.status === 'in_progress') stats.inProgress = count;
      else if (row.status === 'pending_review') stats.pendingReview = count;
      else if (row.status === 'done') stats.done = count;
    }
    return stats;
  }

  async getTaskById(user: RequestUser, taskId: number): Promise<OpsTaskView> {
    assertCanAccessTasks(user);
    const task = await this.taskRepository.findOne({
      where: { id: String(taskId) },
      relations: { steps: true },
    });
    if (!task) {
      throw new NotFoundException('任务不存在');
    }
    assertCanViewTask(user, task);
    const [view] = await this.toTaskViews([task]);
    return view;
  }

  async createManualTask(
    user: RequestUser,
    body: {
      title: string;
      description?: string;
      priority: 'high' | 'medium' | 'low';
      assigneeId?: number;
      dueAt?: string;
      steps: string[];
      productId?: number;
      approverId?: number;
      /** 默认 manual；诊断/助手转任务传 ai_suggestion */
      source?: 'manual' | 'ai_suggestion' | 'ai_auto';
      diagnosisReportId?: number;
      /** 助手会话转任务时关联 ai_session */
      aiSessionId?: number;
      /** 优化包关联方案 */
      optimizationPlanId?: number;
    },
  ): Promise<{ taskId: number }> {
    assertCanAccessTasks(user);

    const stepTexts = body.steps.map((item) => item.trim()).filter((item) => item.length > 0);
    if (stepTexts.length === 0) {
      throw new BadRequestException('至少需要一个有效步骤');
    }

    const assigneeId = body.assigneeId ?? user.id;
    if (isSelfOnlyOperator(user.roleCodes) && assigneeId !== user.id) {
      throw new ForbiddenException('只能给自己创建任务');
    }

    const source = body.source ?? 'manual';
    if (source !== 'manual' && source !== 'ai_suggestion' && source !== 'ai_auto') {
      throw new BadRequestException('无效的任务来源');
    }

    const saved = await this.dataSource.transaction(async (manager) => {
      const taskRepo = manager.getRepository(OpsTask);
      const stepRepo = manager.getRepository(OpsTaskStep);
      const task = await taskRepo.save(
        taskRepo.create({
          title: body.title.trim().slice(0, 256),
          description: body.description?.trim() || null,
          source,
          priority: body.priority,
          status: 'todo',
          assigneeId: String(assigneeId),
          creatorId: String(user.id),
          dueAt: body.dueAt ? new Date(body.dueAt) : null,
          progressPercent: 0,
          productId: body.productId != null ? String(body.productId) : null,
          diagnosisReportId:
            body.diagnosisReportId != null ? String(body.diagnosisReportId) : null,
          aiSessionId: body.aiSessionId != null ? String(body.aiSessionId) : null,
          optimizationPlanId:
            body.optimizationPlanId != null ? String(body.optimizationPlanId) : null,
          approverId: body.approverId != null ? String(body.approverId) : null,
          remindSent: false,
          approvalStep: 0,
          approvalEscalated: false,
        }),
      );

      await stepRepo.save(
        stepTexts.map((content, index) =>
          stepRepo.create({
            taskId: task.id,
            stepOrder: index + 1,
            stepContent: content.slice(0, 512),
            isDone: false,
            doneAt: null,
          }),
        ),
      );
      return task;
    });

    return { taskId: Number(saved.id) };
  }

  async updateTask(
    user: RequestUser,
    taskId: number,
    body: {
      status?: string;
      assigneeId?: number;
      dueAt?: string | null;
      title?: string;
      description?: string | null;
      approverId?: number | null;
    },
  ): Promise<OpsTaskView> {
    assertCanAccessTasks(user);

    await this.dataSource.transaction(async (manager) => {
      const taskRepo = manager.getRepository(OpsTask);
      const task = await taskRepo.findOne({
        where: { id: String(taskId) },
        relations: { steps: true },
      });
      if (!task) {
        throw new NotFoundException('任务不存在');
      }
      assertCanEditTask(user, task);
      const previousStatus = task.status;

      if (body.status != null && body.status !== task.status) {
        if (
          task.status === 'pending_review' &&
          (body.status === 'done' || body.status === 'in_progress')
        ) {
          throw new BadRequestException('待审核任务请使用审批接口通过或驳回');
        }
        // 允许从 todo 直接提交待审：先落到进行中
        if (task.status === 'todo' && body.status === 'pending_review') {
          assertValidStatusTransition(task.status, 'in_progress');
          task.status = 'in_progress';
        }
        assertValidStatusTransition(task.status, body.status);
        assertCanSetStatus(user, previousStatus, body.status);
        assertCanEnterPendingReview(body.status, task.steps ?? []);
        task.status = body.status;
      }
      if (body.title != null) {
        task.title = body.title.trim().slice(0, 256);
      }
      if (body.description !== undefined) {
        task.description = body.description?.trim() || null;
      }
      if (body.dueAt !== undefined) {
        task.dueAt = body.dueAt ? new Date(body.dueAt) : null;
      }
      if (body.assigneeId != null) {
        if (isSelfOnlyOperator(user.roleCodes) && body.assigneeId !== user.id) {
          throw new ForbiddenException('只能将任务指派给自己');
        }
        task.assigneeId = String(body.assigneeId);
      }
      if (body.approverId !== undefined) {
        task.approverId = body.approverId == null ? null : String(body.approverId);
      }

      if (previousStatus !== 'pending_review' && task.status === 'pending_review') {
        await this.taskApprovalService.startReviewFlow(manager, task);
      }

      task.updatedAt = new Date();
      await taskRepo.save(task);
    });

    return this.getTaskById(user, taskId);
  }

  async updateTaskStep(
    user: RequestUser,
    taskId: number,
    stepId: number,
    isDone: boolean,
  ): Promise<{ task: OpsTaskView }> {
    assertCanAccessTasks(user);

    await this.dataSource.transaction(async (manager) => {
      const taskRepo = manager.getRepository(OpsTask);
      const stepRepo = manager.getRepository(OpsTaskStep);
      const task = await taskRepo.findOne({
        where: { id: String(taskId) },
        relations: { steps: true },
      });
      if (!task) {
        throw new NotFoundException('任务不存在');
      }
      assertCanEditTask(user, task);

      const step = (task.steps ?? []).find((item) => Number(item.id) === stepId);
      if (!step) {
        throw new NotFoundException('步骤不存在');
      }

      step.isDone = isDone;
      step.doneAt = isDone ? new Date() : null;
      await stepRepo.save(step);

      const steps = task.steps ?? [];
      const progressPercent = calcProgressPercent(steps, task.status);
      const previousStatus = task.status;
      const nextStatus = deriveStatusFromProgress(task.status, progressPercent);
      if (nextStatus !== task.status) {
        // 一步勾选到 100% 时会跳过 in_progress，补中间态以满足状态机
        if (task.status === 'todo' && nextStatus === 'pending_review') {
          assertValidStatusTransition(task.status, 'in_progress');
          task.status = 'in_progress';
        }
        assertValidStatusTransition(task.status, nextStatus);
        task.status = nextStatus;
      }
      if (previousStatus !== 'pending_review' && task.status === 'pending_review') {
        await this.taskApprovalService.startReviewFlow(manager, task);
      }
      task.progressPercent = progressPercent;
      task.updatedAt = new Date();
      await taskRepo.save(task);
    });

    return { task: await this.getTaskById(user, taskId) };
  }

  /**
   * 审批：按当前 pending 步骤通过/驳回；高优可能多级。写入 audit_log 与站内提醒。
   */
  async approveTask(
    user: RequestUser,
    taskId: number,
    body: { approved: boolean; comment?: string },
  ): Promise<{ taskId: number; status: string; approvalStep: number }> {
    const comment = body.comment?.trim() || '';
    if (!body.approved && !comment) {
      throw new BadRequestException('驳回时必须填写原因');
    }

    return this.dataSource.transaction(async (manager) => {
      const taskRepo = manager.getRepository(OpsTask);
      const approvalRepo = manager.getRepository(OpsTaskApproval);
      const auditRepo = manager.getRepository(AuditLog);
      const task = await taskRepo.findOne({ where: { id: String(taskId) } });
      if (!task) {
        throw new NotFoundException('任务不存在');
      }
      if (task.status !== 'pending_review') {
        throw new BadRequestException('仅待审核任务可审批');
      }

      let current = await this.taskApprovalService.findCurrentPendingStep(manager, task.id);
      if (!current) {
        // 兼容旧数据：现场生成一级步骤
        await this.taskApprovalService.startReviewFlow(manager, task);
        await taskRepo.save(task);
        current = await this.taskApprovalService.findCurrentPendingStep(manager, task.id);
      }
      if (!current) {
        throw new BadRequestException('未找到待处理审批步骤');
      }
      if (!this.taskApprovalService.canActOnStep(user.id, user.roleCodes, current)) {
        throw new ForbiddenException('当前审批步骤无权处理');
      }

      const now = new Date();
      current.status = body.approved ? 'approved' : 'rejected';
      current.comment = comment || null;
      current.actedBy = String(user.id);
      current.actedAt = now;
      await approvalRepo.save(current);

      let nextStatus = task.status;
      if (!body.approved) {
        nextStatus = 'in_progress';
        assertValidStatusTransition(task.status, nextStatus);
        task.status = nextStatus;
        task.rejectReason = comment.slice(0, 500);
        task.approvalStep = current.stepOrder;
        const remaining = await approvalRepo.find({
          where: { taskId: task.id, status: 'pending' },
        });
        for (const row of remaining) {
          row.status = 'skipped';
          await approvalRepo.save(row);
        }
        if (task.assigneeId) {
          await this.taskApprovalService.notifyUsers(
            manager,
            [task.assigneeId],
            '任务已驳回',
            `「${task.title}」被驳回：${comment}`,
            'task_rejected',
            taskId,
          );
        }
      } else {
        const nextStep = await this.taskApprovalService.findCurrentPendingStep(manager, task.id);
        if (nextStep) {
          task.approvalStep = nextStep.stepOrder;
          const recipients = await this.taskApprovalService.resolveStepRecipients(
            manager,
            nextStep,
          );
          await this.taskApprovalService.notifyUsers(
            manager,
            recipients,
            '任务待二级审核',
            `「${task.title}」一级已通过，请继续审批`,
            'task_pending_review',
            taskId,
          );
        } else {
          nextStatus = 'done';
          assertValidStatusTransition(task.status, nextStatus);
          task.status = nextStatus;
          task.rejectReason = null;
          task.approvalStep = current.stepOrder;
          if (task.assigneeId) {
            await this.taskApprovalService.notifyUsers(
              manager,
              [task.assigneeId],
              '任务已通过',
              `「${task.title}」已审批通过`,
              'task_approved',
              taskId,
            );
          }
        }
      }

      task.updatedAt = now;
      await taskRepo.save(task);

      await auditRepo.save(
        auditRepo.create({
          userId: String(user.id),
          action: body.approved ? 'approve_task' : 'reject_task',
          module: 'task',
          traceId: null,
          inputSummary: JSON.stringify({
            taskId,
            approved: body.approved,
            comment: comment || null,
            approvalStep: current.stepOrder,
          }),
          toolResultSummary: null,
          outputSummary: JSON.stringify({
            taskId,
            status: task.status,
            approvalStep: task.approvalStep,
          }),
          success: true,
        }),
      );

      return { taskId, status: task.status, approvalStep: task.approvalStep };
    });
  }

  private async toTaskViews(tasks: OpsTask[]): Promise<OpsTaskView[]> {
    if (tasks.length === 0) return [];
    const approvals = await this.taskApprovalService.listApprovalsForTasks(
      tasks.map((task) => task.id),
    );
    const byTask = new Map<string, OpsTaskApproval[]>();
    for (const row of approvals) {
      const list = byTask.get(row.taskId) ?? [];
      list.push(row);
      byTask.set(row.taskId, list);
    }
    return tasks.map((task) => toTaskView(task, byTask.get(task.id) ?? []));
  }
}

function assertCanAccessTasks(user: RequestUser): void {
  if (user.roleCodes.includes('boss') && !canSeeOpsTasks(user.roleCodes)) {
    throw new ForbiddenException('老板角色不开放任务中心');
  }
  if (!canSeeOpsTasks(user.roleCodes)) {
    throw new ForbiddenException('无任务访问权限');
  }
}

function assertCanViewTask(user: RequestUser, task: OpsTask): void {
  if (isSelfOnlyOperator(user.roleCodes)) {
    if (task.assigneeId == null || Number(task.assigneeId) !== user.id) {
      throw new ForbiddenException('只能查看自己的任务');
    }
  }
}

function assertCanEditTask(user: RequestUser, task: OpsTask): void {
  assertCanViewTask(user, task);
  if (isSelfOnlyOperator(user.roleCodes)) {
    if (task.assigneeId == null || Number(task.assigneeId) !== user.id) {
      throw new ForbiddenException('只能更新自己负责的任务');
    }
  }
}

/** 进入 done / 从审核驳回，需主管或管理员 */
function assertCanSetStatus(user: RequestUser, from: string, to: string): void {
  const needsLead = to === 'done' || (from === 'pending_review' && to === 'in_progress');
  if (!needsLead) {
    return;
  }
  if (!user.roleCodes.includes('ops_lead') && !user.roleCodes.includes('admin')) {
    throw new ForbiddenException('仅主管可审批通过或驳回');
  }
}

function applyVisibilityFilter(qb: SelectQueryBuilder<OpsTask>, user: RequestUser): void {
  if (isSelfOnlyOperator(user.roleCodes)) {
    qb.andWhere('task.assignee_id = :assigneeId', { assigneeId: user.id });
  }
}

function applyListFilters(
  qb: SelectQueryBuilder<OpsTask>,
  user: RequestUser,
  params: { status?: string; source?: string; assigneeId?: number },
): void {
  applyVisibilityFilter(qb, user);
  if (params.status) {
    qb.andWhere('task.status = :status', { status: params.status });
  }
  if (params.source) {
    qb.andWhere('task.source = :source', { source: params.source });
  }
  if (params.assigneeId != null) {
    if (isSelfOnlyOperator(user.roleCodes) && params.assigneeId !== user.id) {
      throw new ForbiddenException('只能查看自己的任务');
    }
    qb.andWhere('task.assignee_id = :filterAssigneeId', {
      filterAssigneeId: params.assigneeId,
    });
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

function toTaskView(task: OpsTask, approvals: OpsTaskApproval[] = []): OpsTaskView {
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
    optimizationPlanId:
      task.optimizationPlanId == null ? null : Number(task.optimizationPlanId),
    approverId: task.approverId == null ? null : Number(task.approverId),
    rejectReason: task.rejectReason ?? null,
    reviewEnteredAt: task.reviewEnteredAt ? task.reviewEnteredAt.toISOString() : null,
    approvalStep: task.approvalStep ?? 0,
    approvalEscalated: Boolean(task.approvalEscalated),
    approvals: approvals.map((row) => ({
      id: Number(row.id),
      stepOrder: row.stepOrder,
      approverId: row.approverId == null ? null : Number(row.approverId),
      roleHint: row.roleHint,
      status: row.status,
      comment: row.comment,
      actedBy: row.actedBy == null ? null : Number(row.actedBy),
      actedAt: row.actedAt ? row.actedAt.toISOString() : null,
    })),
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
