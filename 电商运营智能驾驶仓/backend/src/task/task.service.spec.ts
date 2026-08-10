import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Repository } from 'typeorm';
import { RequestUser } from '../auth/jwt.strategy';
import { OpsTask } from './entities/ops-task.entity';
import { businessDayBoundsUtc, TASK_BUSINESS_TIMEZONE, TaskService } from './task.service';

describe('TaskService', () => {
  const queryBuilder = {
    leftJoinAndSelect: jest.fn(),
    where: jest.fn(),
    andWhere: jest.fn(),
    addOrderBy: jest.fn(),
    getMany: jest.fn<() => Promise<OpsTask[]>>(),
  };

  const taskRepository = {
    createQueryBuilder: jest.fn(() => queryBuilder),
  };

  let service: TaskService;

  beforeEach(() => {
    jest.clearAllMocks();
    queryBuilder.leftJoinAndSelect.mockReturnValue(queryBuilder);
    queryBuilder.where.mockReturnValue(queryBuilder);
    queryBuilder.andWhere.mockReturnValue(queryBuilder);
    queryBuilder.addOrderBy.mockReturnValue(queryBuilder);
    service = new TaskService(taskRepository as unknown as Repository<OpsTask>);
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
    expect(result.list[0]?.steps[0]?.stepContent).toBe('第一步');
  });

  it('does not filter assignee for ops_lead', async () => {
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
});
