import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { DataSource, Repository } from 'typeorm';
import { RequestUser } from '../auth/jwt.strategy';
import { OpsTask } from './entities/ops-task.entity';
import { TaskApprovalService } from './task-approval.service';
import { businessDayBoundsUtc, TASK_BUSINESS_TIMEZONE, TaskService } from './task.service';

const approvalDefaults = {
  approverId: null,
  reviewEnteredAt: null,
  rejectReason: null,
  approvalStep: 0,
  approvalEscalated: false,
};

describe('TaskService', () => {
  const queryBuilder = {
    leftJoinAndSelect: jest.fn(),
    select: jest.fn(),
    addSelect: jest.fn(),
    where: jest.fn(),
    andWhere: jest.fn(),
    groupBy: jest.fn(),
    orderBy: jest.fn(),
    addOrderBy: jest.fn(),
    offset: jest.fn(),
    limit: jest.fn(),
    getMany: jest.fn<() => Promise<OpsTask[]>>(),
    getCount: jest.fn<() => Promise<number>>(),
    getRawMany: jest.fn<() => Promise<Array<{ id?: string; status?: string; cnt?: string }>>>(),
  };

  const taskRepository = {
    createQueryBuilder: jest.fn(() => queryBuilder),
    find: jest.fn<(...args: unknown[]) => Promise<OpsTask[]>>(),
    findOne: jest.fn<(...args: unknown[]) => Promise<OpsTask | null>>(),
  };

  const dataSource = {
    transaction: jest.fn(),
  };

  const taskApprovalService = {
    listApprovalsForTasks: jest.fn<(...args: unknown[]) => Promise<unknown[]>>(),
    startReviewFlow: jest.fn(),
  };

  let service: TaskService;

  beforeEach(() => {
    jest.clearAllMocks();
    queryBuilder.leftJoinAndSelect.mockReturnValue(queryBuilder);
    queryBuilder.select.mockReturnValue(queryBuilder);
    queryBuilder.addSelect.mockReturnValue(queryBuilder);
    queryBuilder.where.mockReturnValue(queryBuilder);
    queryBuilder.andWhere.mockReturnValue(queryBuilder);
    queryBuilder.groupBy.mockReturnValue(queryBuilder);
    queryBuilder.orderBy.mockReturnValue(queryBuilder);
    queryBuilder.addOrderBy.mockReturnValue(queryBuilder);
    queryBuilder.offset.mockReturnValue(queryBuilder);
    queryBuilder.limit.mockReturnValue(queryBuilder);
    taskApprovalService.listApprovalsForTasks.mockResolvedValue([]);
    service = new TaskService(
      taskRepository as unknown as Repository<OpsTask>,
      dataSource as unknown as DataSource,
      taskApprovalService as unknown as TaskApprovalService,
    );
  });

  it('returns empty list for boss', async () => {
    const user: RequestUser = {
      id: 4,
      username: 'boss1',
      displayName: '老板',
      roleCodes: ['boss'],
    };
    const result = await service.listTodayTasks(user);
    expect(result).toEqual({ list: [] });
    expect(taskRepository.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('filters assignee for operator-only', async () => {
    queryBuilder.getMany.mockResolvedValue([
      {
        id: '1',
        title: '运营任务',
        description: null,
        source: 'manual',
        priority: 'high',
        status: 'todo',
        assigneeId: '3',
        creatorId: '2',
        dueAt: new Date('2026-08-10T10:00:00.000Z'),
        progressPercent: 0,
        productId: null,
        diagnosisReportId: null,
        aiSessionId: null,
        remindSent: false,
        ...approvalDefaults,
        createdAt: new Date(),
        updatedAt: new Date(),
        steps: [
          {
            id: '10',
            taskId: '1',
            stepOrder: 1,
            stepContent: '第一步',
            isDone: false,
            doneAt: null,
            createdAt: new Date(),
          },
        ],
      } as OpsTask,
    ]);

    const user: RequestUser = {
      id: 3,
      username: 'operator1',
      displayName: '运营小王',
      roleCodes: ['operator'],
    };
    const result = await service.listTodayTasks(user);
    expect(queryBuilder.andWhere).toHaveBeenCalledWith('task.assignee_id = :assigneeId', {
      assigneeId: 3,
    });
    expect(result.list).toHaveLength(1);
    expect(result.list[0]?.id).toBe(1);
  });

  it('does not filter assignee for ops_lead today list', async () => {
    queryBuilder.getMany.mockResolvedValue([]);
    const user: RequestUser = {
      id: 2,
      username: 'liujie',
      displayName: '刘洁',
      roleCodes: ['ops_lead', 'operator'],
    };
    await service.listTodayTasks(user);
    const assigneeCalls = queryBuilder.andWhere.mock.calls.filter(
      (call) => typeof call[0] === 'string' && call[0].includes('assignee_id'),
    );
    expect(assigneeCalls).toHaveLength(0);
  });

  it('computes Asia/Shanghai day bounds', () => {
    const { dayStartUtc, dayEndUtc } = businessDayBoundsUtc(
      new Date('2026-08-10T02:00:00.000Z'),
      TASK_BUSINESS_TIMEZONE,
    );
    expect(dayEndUtc.getTime()).toBeGreaterThan(dayStartUtc.getTime());
    expect(dayEndUtc.getTime() - dayStartUtc.getTime()).toBe(24 * 60 * 60 * 1000);
  });

  it('aggregates four status stats', async () => {
    queryBuilder.getRawMany.mockResolvedValue([
      { status: 'todo', cnt: '2' },
      { status: 'in_progress', cnt: '1' },
      { status: 'pending_review', cnt: '1' },
      { status: 'done', cnt: '3' },
    ]);
    const user: RequestUser = {
      id: 2,
      username: 'liujie',
      displayName: '刘洁',
      roleCodes: ['ops_lead'],
    };
    const stats = await service.getTaskStats(user, 'team');
    expect(stats).toEqual({
      todo: 2,
      inProgress: 1,
      pendingReview: 1,
      done: 3,
    });
  });

  it('creates manual task with source fixed', async () => {
    const createTask = jest.fn((value: unknown) => value);
    const saveTask = jest.fn(async (value: { id?: string }) => ({ ...value, id: '99' }));
    const createStep = jest.fn((value: unknown) => value);
    const saveSteps = jest.fn(async (value: unknown) => value);
    dataSource.transaction.mockImplementation(async (fn: (m: unknown) => Promise<unknown>) =>
      fn({
        getRepository: (entity: unknown) => {
          if (entity === OpsTask) {
            return { create: createTask, save: saveTask };
          }
          return { create: createStep, save: saveSteps };
        },
      }),
    );

    const user: RequestUser = {
      id: 3,
      username: 'operator1',
      displayName: '运营小王',
      roleCodes: ['operator'],
    };
    const result = await service.createManualTask(user, {
      title: '新建任务',
      priority: 'medium',
      steps: ['步骤 A', '步骤 B'],
    });
    expect(result).toEqual({ taskId: 99 });
    expect(createTask).toHaveBeenCalledWith(
      expect.objectContaining({
        source: 'manual',
        status: 'todo',
        assigneeId: '3',
        creatorId: '3',
      }),
    );
    expect(saveSteps).toHaveBeenCalled();
  });

  it('lists tasks with status filter and pagination ids', async () => {
    queryBuilder.getCount.mockResolvedValue(1);
    queryBuilder.getRawMany.mockResolvedValue([{ id: '7' }]);
    taskRepository.find.mockResolvedValue([
      {
        id: '7',
        title: '筛选任务',
        description: null,
        source: 'manual',
        priority: 'low',
        status: 'todo',
        assigneeId: '3',
        creatorId: '3',
        dueAt: null,
        progressPercent: 0,
        productId: null,
        diagnosisReportId: null,
        aiSessionId: null,
        remindSent: false,
        ...approvalDefaults,
        createdAt: new Date(),
        updatedAt: new Date(),
        steps: [],
      } as OpsTask,
    ]);

    const user: RequestUser = {
      id: 3,
      username: 'operator1',
      displayName: '运营小王',
      roleCodes: ['operator'],
    };
    const result = await service.listTasks(user, {
      status: 'todo',
      page: 1,
      pageSize: 20,
    });
    expect(result.total).toBe(1);
    expect(result.list[0]?.id).toBe(7);
    expect(queryBuilder.andWhere).toHaveBeenCalledWith('task.status = :status', {
      status: 'todo',
    });
  });
});
