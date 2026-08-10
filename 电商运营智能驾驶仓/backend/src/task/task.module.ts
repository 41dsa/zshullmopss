import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SiteNotification } from '../platform/entities/site-notification.entity';
import { AuditLog } from './entities/audit-log.entity';
import { OpsTaskApproval } from './entities/ops-task-approval.entity';
import { OpsTaskStep } from './entities/ops-task-step.entity';
import { OpsTask } from './entities/ops-task.entity';
import { TaskApprovalService } from './task-approval.service';
import { TaskController } from './task.controller';
import { TaskService } from './task.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      OpsTask,
      OpsTaskStep,
      OpsTaskApproval,
      AuditLog,
      SiteNotification,
    ]),
  ],
  controllers: [TaskController],
  providers: [TaskService, TaskApprovalService],
  exports: [TaskService, TaskApprovalService, TypeOrmModule],
})
export class TaskModule {}
