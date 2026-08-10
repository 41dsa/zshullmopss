import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, Repository } from 'typeorm';
import { RequestUser } from '../auth/jwt.strategy';
import { SiteNotification } from '../platform/entities/site-notification.entity';
import { OpsTask } from '../task/entities/ops-task.entity';
import { NotificationService } from './notification.service';

describe('NotificationService', () => {
  const notifyQb = {
    where: jest.fn(),
    andWhere: jest.fn(),
    orderBy: jest.fn(),
    offset: jest.fn(),
    limit: jest.fn(),
    getCount: jest.fn<() => Promise<number>>(),
    getMany: jest.fn<() => Promise<SiteNotification[]>>(),
  };

  const taskQb = {
    where: jest.fn(),
    andWhere: jest.fn(),
    getMany: jest.fn<() => Promise<OpsTask[]>>(),
  };

  const notificationRepository = {
    createQueryBuilder: jest.fn(() => notifyQb),
    count: jest.fn<() => Promise<number>>(),
    findOne: jest.fn<(...args: unknown[]) => Promise<SiteNotification | null>>(),
    save: jest.fn<(...args: unknown[]) => Promise<SiteNotification>>(),
  };

  const taskRepository = {
    createQueryBuilder: jest.fn(() => taskQb),
  };

  const notifyRepoInTx = {
    create: jest.fn((row: unknown) => row),
    save: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
  };

  const taskRepoInTx = {
    save: jest.fn<(...args: unknown[]) => Promise<unknown>>(),
  };

  const dataSource = {
    transaction: jest.fn(async (fn: (manager: unknown) => Promise<unknown>) =>
      fn({
        getRepository: (entity: { name: string }) => {
          if (entity.name === 'SiteNotification') return notifyRepoInTx;
          if (entity.name === 'OpsTask') return taskRepoInTx;
          throw new Error(`unexpected ${entity.name}`);
        },
      }),
    ),
  };

  const configService = {
    get: jest.fn((_key: string, fallback?: string) => fallback),
  };

  let service: NotificationService;

  beforeEach(() => {
    jest.clearAllMocks();
    notifyQb.where.mockReturnValue(notifyQb);
    notifyQb.andWhere.mockReturnValue(notifyQb);
    notifyQb.orderBy.mockReturnValue(notifyQb);
    notifyQb.offset.mockReturnValue(notifyQb);
    notifyQb.limit.mockReturnValue(notifyQb);
    taskQb.where.mockReturnValue(taskQb);
    taskQb.andWhere.mockReturnValue(taskQb);
    service = new NotificationService(
      notificationRepository as unknown as Repository<SiteNotification>,
      taskRepository as unknown as Repository<OpsTask>,
      dataSource as unknown as DataSource,
      configService as unknown as ConfigService,
    );
  });

  it('lists notifications for current user with unreadCount', async () => {
    notifyQb.getCount.mockResolvedValue(1);
    notifyQb.getMany.mockResolvedValue([
      {
        id: '9',
        userId: '3',
        title: '任务已到期',
        content: '请处理',
        notifyType: 'task_due',
        refType: 'task',
        refId: '1',
        isRead: false,
        createdAt: new Date('2026-08-10T02:00:00.000Z'),
      } as SiteNotification,
    ]);
    notificationRepository.count.mockResolvedValue(1);

    const user: RequestUser = {
      id: 3,
      username: 'operator1',
      displayName: '运营小王',
      roleCodes: ['operator'],
    };
    const result = await service.listNotifications(user, { page: 1, pageSize: 20 });
    expect(result.total).toBe(1);
    expect(result.unreadCount).toBe(1);
    expect(result.list[0]?.id).toBe(9);
    expect(result.list[0]?.notifyType).toBe('task_due');
  });

  it('marks own notification as read', async () => {
    const row = {
      id: '9',
      userId: '3',
      isRead: false,
    } as SiteNotification;
    notificationRepository.findOne.mockResolvedValue(row);
    notificationRepository.save.mockResolvedValue({ ...row, isRead: true });

    const user: RequestUser = {
      id: 3,
      username: 'operator1',
      displayName: '运营小王',
      roleCodes: ['operator'],
    };
    await expect(service.markRead(user, 9)).resolves.toEqual({ success: true });
    expect(row.isRead).toBe(true);
  });

  it('throws when marking missing notification', async () => {
    notificationRepository.findOne.mockResolvedValue(null);
    const user: RequestUser = {
      id: 3,
      username: 'operator1',
      displayName: '运营小王',
      roleCodes: ['operator'],
    };
    await expect(service.markRead(user, 404)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('creates due reminder and sets remind_sent', async () => {
    const dueAt = new Date('2026-08-09T10:00:00.000Z');
    const task = {
      id: '11',
      title: '逾期任务',
      status: 'todo',
      assigneeId: '3',
      dueAt,
      remindSent: false,
      updatedAt: new Date(),
    } as OpsTask;
    taskQb.getMany.mockResolvedValue([task]);

    const result = await service.scanTaskDueReminders(new Date('2026-08-10T12:00:00.000Z'));
    expect(result.created).toBe(1);
    expect(task.remindSent).toBe(true);
    expect(notifyRepoInTx.save).toHaveBeenCalledWith(
      expect.objectContaining({
        notifyType: 'task_due',
        userId: '3',
        refType: 'task',
        refId: '11',
      }),
    );
  });

  it('creates near_due when within window but not yet overdue', async () => {
    const now = new Date('2026-08-10T08:00:00.000Z');
    const dueAt = new Date('2026-08-10T20:00:00.000Z');
    const task = {
      id: '12',
      title: '临近任务',
      status: 'in_progress',
      assigneeId: '3',
      dueAt,
      remindSent: false,
      updatedAt: new Date(),
    } as OpsTask;
    taskQb.getMany.mockResolvedValue([task]);

    const result = await service.scanTaskDueReminders(now);
    expect(result.created).toBe(1);
    expect(notifyRepoInTx.save).toHaveBeenCalledWith(
      expect.objectContaining({ notifyType: 'task_near_due' }),
    );
  });
});
