import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { RequestUser } from '../auth/jwt.strategy';
import { SiteNotification } from '../platform/entities/site-notification.entity';
import { OpsTask } from '../task/entities/ops-task.entity';

export interface SiteNotificationView {
  id: number;
  title: string;
  content: string;
  notifyType: string;
  refType: string | null;
  refId: number | null;
  isRead: boolean;
  createdAt: string;
}

/** 临近到期窗口（小时），可用环境变量 TASK_REMIND_NEAR_HOURS 覆盖 */
export const DEFAULT_TASK_REMIND_NEAR_HOURS = 24;

@Injectable()
export class NotificationService {
  constructor(
    @InjectRepository(SiteNotification)
    private readonly notificationRepository: Repository<SiteNotification>,
    @InjectRepository(OpsTask)
    private readonly taskRepository: Repository<OpsTask>,
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
  ) {}

  async listNotifications(
    user: RequestUser,
    params: { isRead?: boolean; page: number; pageSize: number },
  ): Promise<{ list: SiteNotificationView[]; total: number; unreadCount: number }> {
    const page = Math.max(1, params.page);
    const pageSize = Math.min(100, Math.max(1, params.pageSize));

    const qb = this.notificationRepository
      .createQueryBuilder('n')
      .where('n.user_id = :userId', { userId: user.id })
      .orderBy('n.created_at', 'DESC');

    if (params.isRead !== undefined) {
      qb.andWhere('n.is_read = :isRead', { isRead: params.isRead });
    }

    const total = await qb.getCount();
    const rows = await qb
      .offset((page - 1) * pageSize)
      .limit(pageSize)
      .getMany();

    const unreadCount = await this.notificationRepository.count({
      where: { userId: String(user.id), isRead: false },
    });

    return {
      list: rows.map(toView),
      total,
      unreadCount,
    };
  }

  async markRead(
    user: RequestUser,
    notificationId: number,
  ): Promise<{ success: true }> {
    const row = await this.notificationRepository.findOne({
      where: { id: String(notificationId), userId: String(user.id) },
    });
    if (!row) {
      throw new NotFoundException('提醒不存在');
    }
    if (!row.isRead) {
      row.isRead = true;
      await this.notificationRepository.save(row);
    }
    return { success: true };
  }

  /**
   * 扫描临近/已到期且未提醒的任务，写入站内提醒并标记 remind_sent。
   * @returns 本次新产生的提醒条数
   */
  async scanTaskDueReminders(now: Date = new Date()): Promise<{ created: number }> {
    const nearHours = Number(
      this.configService.get<string>(
        'TASK_REMIND_NEAR_HOURS',
        String(DEFAULT_TASK_REMIND_NEAR_HOURS),
      ),
    );
    const nearUntil = new Date(now.getTime() + Math.max(1, nearHours) * 60 * 60 * 1000);

    const tasks = await this.taskRepository
      .createQueryBuilder('task')
      .where('task.status <> :done', { done: 'done' })
      .andWhere('task.remind_sent = false')
      .andWhere('task.due_at IS NOT NULL')
      .andWhere('task.assignee_id IS NOT NULL')
      .andWhere('task.due_at <= :nearUntil', { nearUntil })
      .getMany();

    if (tasks.length === 0) {
      return { created: 0 };
    }

    let created = 0;
    await this.dataSource.transaction(async (manager) => {
      const taskRepo = manager.getRepository(OpsTask);
      const notifyRepo = manager.getRepository(SiteNotification);

      for (const task of tasks) {
        if (!task.dueAt || !task.assigneeId) {
          continue;
        }
        const overdue = task.dueAt.getTime() <= now.getTime();
        const notifyType = overdue ? 'task_due' : 'task_near_due';
        const title = overdue ? '任务已到期' : '任务即将到期';
        const content = `「${task.title}」${overdue ? '已过截止时间' : '即将到期'}，请尽快处理。`.slice(
          0,
          512,
        );

        await notifyRepo.save(
          notifyRepo.create({
            userId: String(task.assigneeId),
            title,
            content,
            notifyType,
            refType: 'task',
            refId: task.id,
            isRead: false,
          }),
        );

        task.remindSent = true;
        task.updatedAt = new Date();
        await taskRepo.save(task);
        created += 1;
      }
    });

    return { created };
  }
}

function toView(row: SiteNotification): SiteNotificationView {
  return {
    id: Number(row.id),
    title: row.title,
    content: row.content,
    notifyType: row.notifyType,
    refType: row.refType,
    refId: row.refId == null ? null : Number(row.refId),
    isRead: row.isRead,
    createdAt: row.createdAt.toISOString(),
  };
}
