import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { RequestUser } from '../auth/jwt.strategy';
import { OpsTask } from './entities/ops-task.entity';
import { TaskService } from './task.service';

describe('TaskService.approveTask', () => {
  const taskRepository = {
    createQueryBuilder: jest.fn(),
    find: jest.fn(),
    findOne: jest.fn<(...args: unknown[]) => Promise<OpsTask | null>>(),
  };

  const taskRepoInTx = {
    findOne: jest.fn<(...args: unknown[]) => Promise<OpsTask | null>>(),
    save: jest.fn<(...args: unknown[]) => Promise<OpsTask>>(),
  };

  const auditRepoInTx = {
    create: jest.fn((row: unknown) => row),
    save: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
  };

  const dataSource = {
    transaction: jest.fn(async (fn: (manager: unknown) => Promise<unknown>) =>
      fn({
        getRepository: (entity: { name: string }) => {
          if (entity.name === 'OpsTask') return taskRepoInTx;
          if (entity.name === 'AuditLog') return auditRepoInTx;
          throw new Error(`unexpected repo ${entity.name}`);
        },
      }),
    ),
  };

  let service: TaskService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new TaskService(
      taskRepository as unknown as Repository<OpsTask>,
      dataSource as unknown as DataSource,
    );
  });

  it('rejects operator', async () => {
    const user: RequestUser = {
      id: 3,
      username: 'operator1',
      displayName: '运营小王',
      roleCodes: ['operator'],
    };
    await expect(service.approveTask(user, 1, { approved: true })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('approves pending_review to done and writes audit', async () => {
    const task = {
      id: '5',
      status: 'pending_review',
      updatedAt: new Date(),
    } as OpsTask;
    taskRepoInTx.findOne.mockResolvedValue(task);
    taskRepoInTx.save.mockImplementation(async (row) => row as OpsTask);

    const user: RequestUser = {
      id: 2,
      username: 'liujie',
      displayName: '刘洁',
      roleCodes: ['ops_lead', 'operator'],
    };
    const result = await service.approveTask(user, 5, { approved: true, comment: '通过' });
    expect(result).toEqual({ taskId: 5, status: 'done' });
    expect(task.status).toBe('done');
    expect(auditRepoInTx.save).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'approve_task',
        module: 'task',
        userId: '2',
        success: true,
      }),
    );
  });

  it('rejects to in_progress', async () => {
    const task = {
      id: '5',
      status: 'pending_review',
      updatedAt: new Date(),
    } as OpsTask;
    taskRepoInTx.findOne.mockResolvedValue(task);
    taskRepoInTx.save.mockImplementation(async (row) => row as OpsTask);

    const user: RequestUser = {
      id: 2,
      username: 'liujie',
      displayName: '刘洁',
      roleCodes: ['ops_lead'],
    };
    const result = await service.approveTask(user, 5, { approved: false, comment: '请补充' });
    expect(result).toEqual({ taskId: 5, status: 'in_progress' });
    expect(auditRepoInTx.save).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'reject_task' }),
    );
  });

  it('rejects when not pending_review', async () => {
    taskRepoInTx.findOne.mockResolvedValue({
      id: '5',
      status: 'in_progress',
    } as OpsTask);
    const user: RequestUser = {
      id: 2,
      username: 'liujie',
      displayName: '刘洁',
      roleCodes: ['ops_lead'],
    };
    await expect(service.approveTask(user, 5, { approved: true })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
