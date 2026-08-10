import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { RequestUser } from '../auth/jwt.strategy';
import { OpsTaskApproval } from './entities/ops-task-approval.entity';
import { OpsTask } from './entities/ops-task.entity';
import { TaskApprovalService } from './task-approval.service';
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

  const approvalRepoInTx = {
    find: jest.fn<(...args: unknown[]) => Promise<OpsTaskApproval[]>>(),
    save: jest.fn<(...args: unknown[]) => Promise<OpsTaskApproval>>(),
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
          if (entity.name === 'OpsTaskApproval') return approvalRepoInTx;
          if (entity.name === 'AuditLog') return auditRepoInTx;
          throw new Error(`unexpected repo ${entity.name}`);
        },
      }),
    ),
  };

  const taskApprovalService = {
    findCurrentPendingStep: jest.fn<(...args: unknown[]) => Promise<OpsTaskApproval | null>>(),
    startReviewFlow: jest.fn<(...args: unknown[]) => Promise<void>>(),
    canActOnStep: jest.fn<(...args: unknown[]) => boolean>(),
    notifyUsers: jest.fn<(...args: unknown[]) => Promise<void>>(),
    resolveStepRecipients: jest.fn<(...args: unknown[]) => Promise<string[]>>(),
    listApprovalsForTasks: jest.fn<(...args: unknown[]) => Promise<OpsTaskApproval[]>>(),
  };

  let service: TaskService;

  beforeEach(() => {
    jest.clearAllMocks();
    approvalRepoInTx.find.mockResolvedValue([]);
    approvalRepoInTx.save.mockImplementation(async (row) => row as OpsTaskApproval);
    taskApprovalService.canActOnStep.mockReturnValue(true);
    taskApprovalService.notifyUsers.mockResolvedValue(undefined);
    taskApprovalService.resolveStepRecipients.mockResolvedValue([]);
    service = new TaskService(
      taskRepository as unknown as Repository<OpsTask>,
      dataSource as unknown as DataSource,
      taskApprovalService as unknown as TaskApprovalService,
    );
  });

  it('rejects when operator cannot act on step', async () => {
    taskRepoInTx.findOne.mockResolvedValue({
      id: '1',
      status: 'pending_review',
      title: 't',
    } as OpsTask);
    taskApprovalService.findCurrentPendingStep.mockResolvedValue({
      id: '10',
      taskId: '1',
      stepOrder: 1,
      status: 'pending',
      roleHint: 'ops_lead',
    } as OpsTaskApproval);
    taskApprovalService.canActOnStep.mockReturnValue(false);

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

  it('requires reject comment', async () => {
    const user: RequestUser = {
      id: 2,
      username: 'liujie',
      displayName: '刘洁',
      roleCodes: ['ops_lead'],
    };
    await expect(service.approveTask(user, 5, { approved: false })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('approves pending_review to done and writes audit', async () => {
    const task = {
      id: '5',
      status: 'pending_review',
      title: '待审任务',
      assigneeId: '3',
      approvalStep: 1,
      updatedAt: new Date(),
    } as OpsTask;
    taskRepoInTx.findOne.mockResolvedValue(task);
    taskRepoInTx.save.mockImplementation(async (row) => row as OpsTask);
    taskApprovalService.findCurrentPendingStep
      .mockResolvedValueOnce({
        id: '10',
        taskId: '5',
        stepOrder: 1,
        status: 'pending',
        roleHint: 'ops_lead',
      } as OpsTaskApproval)
      .mockResolvedValueOnce(null);

    const user: RequestUser = {
      id: 2,
      username: 'liujie',
      displayName: '刘洁',
      roleCodes: ['ops_lead', 'operator'],
    };
    const result = await service.approveTask(user, 5, { approved: true, comment: '通过' });
    expect(result).toEqual({ taskId: 5, status: 'done', approvalStep: 1 });
    expect(task.status).toBe('done');
    expect(auditRepoInTx.save).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'approve_task',
        module: 'task',
        userId: '2',
        success: true,
      }),
    );
    expect(taskApprovalService.notifyUsers).toHaveBeenCalled();
  });

  it('rejects to in_progress with reason', async () => {
    const task = {
      id: '5',
      status: 'pending_review',
      title: '待审任务',
      assigneeId: '3',
      approvalStep: 1,
      updatedAt: new Date(),
    } as OpsTask;
    taskRepoInTx.findOne.mockResolvedValue(task);
    taskRepoInTx.save.mockImplementation(async (row) => row as OpsTask);
    taskApprovalService.findCurrentPendingStep.mockResolvedValue({
      id: '10',
      taskId: '5',
      stepOrder: 1,
      status: 'pending',
      roleHint: 'ops_lead',
    } as OpsTaskApproval);

    const user: RequestUser = {
      id: 2,
      username: 'liujie',
      displayName: '刘洁',
      roleCodes: ['ops_lead'],
    };
    const result = await service.approveTask(user, 5, { approved: false, comment: '请补充' });
    expect(result).toEqual({ taskId: 5, status: 'in_progress', approvalStep: 1 });
    expect(task.rejectReason).toBe('请补充');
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
