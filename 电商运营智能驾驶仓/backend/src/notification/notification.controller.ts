import { Controller, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { RequestUser } from '../auth/jwt.strategy';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { Public } from '../common/auth/public.decorator';
import { Roles } from '../common/auth/roles.decorator';
import { ListNotificationsQueryDto } from './dto/list-notifications.query.dto';
import { NotificationService } from './notification.service';

@Controller('notifications')
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  @Public()
  @Get('_meta')
  meta() {
    return { module: 'notifications', status: 'ready' };
  }

  @Get()
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  list(@CurrentUser() user: RequestUser, @Query() query: ListNotificationsQueryDto) {
    return this.notificationService.listNotifications(user, {
      isRead: query.isRead,
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
    });
  }

  /** 手动触发扫描（联调/验收）；生产亦可由 Worker 周期执行 */
  @Post('scan')
  @Roles('admin')
  scan() {
    return this.notificationService.scanTaskDueReminders();
  }

  @Post(':notificationId/read')
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  markRead(
    @CurrentUser() user: RequestUser,
    @Param('notificationId', ParseIntPipe) notificationId: number,
  ) {
    return this.notificationService.markRead(user, notificationId);
  }
}
