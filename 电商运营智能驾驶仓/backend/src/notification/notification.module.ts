import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SiteNotification } from '../platform/entities/site-notification.entity';
import { TaskModule } from '../task/task.module';
import { OpsTask } from '../task/entities/ops-task.entity';
import { NotificationController } from './notification.controller';
import { NotificationService } from './notification.service';
import { TaskRemindWorker } from './task-remind.worker';

@Module({
  imports: [
    TypeOrmModule.forFeature([SiteNotification, OpsTask]),
    forwardRef(() => TaskModule),
  ],
  controllers: [NotificationController],
  providers: [NotificationService, TaskRemindWorker],
  exports: [NotificationService],
})
export class NotificationModule {}
