import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import { SiteNotification } from '../platform/entities/site-notification.entity';
import { OpsTaskApproval } from './entities/ops-task-approval.entity';
import { OpsTask } from './entities/ops-task.entity';

/** 待审超时升级小时数，可用 TASK_APPROVAL_ESCALATE_HOURS 覆盖 */
export const DEFAULT_APPROVAL_ESCALATE_HOURS = 24;

@Injectable()
export class TaskApprovalService {
  constructor(
    @InjectRepository(OpsTaskApproval)
    private readonly approvalRepository: Repository<OpsTaskApproval>,
    @InjectRepository(SiteNotification)
    private readonly notificationRepository: Repository<SiteNotification>,
  ) {}

  /**
   * 进入待审：重建审批步骤并通知一级审批人。
   * 默认一级=指定审批人/ops_lead；高优再加二级 admin。
   */
  async startReviewFlow(manager: EntityManager, task: OpsTask): Promise<void> {
    const approvalRepo = manager.getRepository(OpsTaskApproval);
    const notifyRepo = manager.getRepository(SiteNotification);

    await approvalRepo.delete({ taskId: task.id });

    const steps: Array<Partial<OpsTaskApproval>> = [
      {
        taskId: task.id,
        stepOrder: 1,
        approverId: task.approverId,
        roleHint: task.approverId ? null : 'ops_lead',
        status: 'pending',
      },
    ];
    if (task.priority === 'high') {
      steps.push({
        taskId: task.id,
        stepOrder: 2,
        approverId: null,
        roleHint: 'admin',
        status: 'pending',
      });
    }

    await approvalRepo.save(steps.map((row) => approvalRepo.create(row)));

    task.reviewEnteredAt = new Date();
    task.rejectReason = null;
    task.approvalStep = 1;
    task.approvalEscalated = false;

    const recipients = await this.resolveStepRecipients(manager, steps[0]!);
    await this.writeNotifications(
      notifyRepo,
      recipients,
      '任务待审核',
      `「${task.title}」已提交审核，请尽快处理`,
      'task_pending_review',
      Number(task.id),
    );
  }

  async findCurrentPendingStep(
    manager: EntityManager,
    taskId: string,
  ): Promise<OpsTaskApproval | null> {
    return manager.getRepository(OpsTaskApproval).findOne({
      where: { taskId, status: 'pending' },
      order: { stepOrder: 'ASC' },
    });
  }

  async listApprovals(taskId: string): Promise<OpsTaskApproval[]> {
    return this.approvalRepository.find({
      where: { taskId },
      order: { stepOrder: 'ASC' },
    });
  }

  async listApprovalsForTasks(taskIds: string[]): Promise<OpsTaskApproval[]> {
    if (taskIds.length === 0) return [];
    return this.approvalRepository.find({
      where: { taskId: In(taskIds) },
      order: { stepOrder: 'ASC' },
    });
  }

  canActOnStep(userId: number, roleCodes: string[], step: OpsTaskApproval): boolean {
    if (roleCodes.includes('admin')) return true;
    if (step.approverId != null && Number(step.approverId) === userId) return true;
    if (step.roleHint && roleCodes.includes(step.roleHint)) return true;
    return false;
  }

  async notifyUsers(
    manager: EntityManager,
    userIds: string[],
    title: string,
    content: string,
    notifyType: string,
    taskId: number,
  ): Promise<void> {
    const notifyRepo = manager.getRepository(SiteNotification);
    await this.writeNotifications(notifyRepo, userIds, title, content, notifyType, taskId);
  }

  async resolveStepRecipients(
    manager: EntityManager,
    step: Partial<OpsTaskApproval>,
  ): Promise<string[]> {
    if (step.approverId) {
      return [String(step.approverId)];
    }
    if (step.roleHint) {
      return this.listUserIdsByRole(manager, step.roleHint);
    }
    return this.listUserIdsByRole(manager, 'ops_lead');
  }

  async listUserIdsByRole(manager: EntityManager, roleCode: string): Promise<string[]> {
    const rows: Array<{ user_id: string }> = await manager.query(
      `SELECT DISTINCT ur.user_id
       FROM sys_user_role ur
       INNER JOIN sys_role r ON r.id = ur.role_id
       INNER JOIN sys_user u ON u.id = ur.user_id
       WHERE r.role_code = $1 AND u.status = 1`,
      [roleCode],
    );
    return rows.map((row) => String(row.user_id));
  }

  /** 超时未审：通知管理员并标记已升级 */
  async escalateOverdueReviews(hours: number): Promise<number> {
    const cutoff = new Date(Date.now() - hours * 3600_000);
    const overdue = await this.approvalRepository.manager.getRepository(OpsTask).find({
      where: {
        status: 'pending_review',
        approvalEscalated: false,
      },
    });
    const targets = overdue.filter(
      (task) => task.reviewEnteredAt != null && task.reviewEnteredAt <= cutoff,
    );
    if (targets.length === 0) return 0;

    const adminIds = await this.listUserIdsByRole(this.approvalRepository.manager, 'admin');
    let created = 0;
    for (const task of targets) {
      task.approvalEscalated = true;
      task.updatedAt = new Date();
      await this.approvalRepository.manager.getRepository(OpsTask).save(task);
      if (adminIds.length === 0) continue;
      await this.writeNotifications(
        this.notificationRepository,
        adminIds,
        '审批超时升级',
        `「${task.title}」待审已超过 ${hours} 小时，请尽快处理或督办`,
        'task_approval_escalated',
        Number(task.id),
      );
      created += adminIds.length;
    }
    return created;
  }

  private async writeNotifications(
    notifyRepo: Repository<SiteNotification>,
    userIds: string[],
    title: string,
    content: string,
    notifyType: string,
    taskId: number,
  ): Promise<void> {
    const unique = [...new Set(userIds.filter(Boolean))];
    if (unique.length === 0) return;
    await notifyRepo.save(
      unique.map((userId) =>
        notifyRepo.create({
          userId,
          title: title.slice(0, 128),
          content: content.slice(0, 512),
          notifyType,
          refType: 'task',
          refId: String(taskId),
          isRead: false,
        }),
      ),
    );
  }
}
