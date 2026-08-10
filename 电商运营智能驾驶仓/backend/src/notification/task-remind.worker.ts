import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DEFAULT_APPROVAL_ESCALATE_HOURS,
  TaskApprovalService,
} from '../task/task-approval.service';
import { NotificationService } from './notification.service';

/** 默认扫描间隔 60s；环境变量 TASK_REMIND_SCAN_MS */
export const DEFAULT_TASK_REMIND_SCAN_MS = 60_000;

@Injectable()
export class TaskRemindWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TaskRemindWorker.name);
  private running = false;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly notificationService: NotificationService,
    private readonly taskApprovalService: TaskApprovalService,
    private readonly configService: ConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    this.running = true;
    // 启动后立即扫一次，便于本地验收
    await this.runOnce();
    this.scheduleNext();
    this.logger.log('task remind worker started');
  }

  onModuleDestroy(): void {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private scheduleNext(): void {
    if (!this.running) {
      return;
    }
    const intervalMs = Number(
      this.configService.get<string>('TASK_REMIND_SCAN_MS', String(DEFAULT_TASK_REMIND_SCAN_MS)),
    );
    const delay =
      Number.isFinite(intervalMs) && intervalMs >= 5_000 ? intervalMs : DEFAULT_TASK_REMIND_SCAN_MS;
    this.timer = setTimeout(() => {
      void this.runOnce().finally(() => this.scheduleNext());
    }, delay);
  }

  private async runOnce(): Promise<void> {
    try {
      const result = await this.notificationService.scanTaskDueReminders();
      if (result.created > 0) {
        this.logger.log(`task remind created=${result.created}`);
      }
    } catch (error) {
      this.logger.error(
        `task remind scan failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    try {
      const hours = Number(
        this.configService.get<string>(
          'TASK_APPROVAL_ESCALATE_HOURS',
          String(DEFAULT_APPROVAL_ESCALATE_HOURS),
        ),
      );
      const escalateHours =
        Number.isFinite(hours) && hours > 0 ? hours : DEFAULT_APPROVAL_ESCALATE_HOURS;
      const escalated = await this.taskApprovalService.escalateOverdueReviews(escalateHours);
      if (escalated > 0) {
        this.logger.log(`approval escalate notifications=${escalated}`);
      }
    } catch (error) {
      this.logger.error(
        `approval escalate failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
