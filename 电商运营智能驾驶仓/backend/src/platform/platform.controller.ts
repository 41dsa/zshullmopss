import { Body, Controller, Get, Param, ParseIntPipe, Post, Put } from '@nestjs/common';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { Public } from '../common/auth/public.decorator';
import { Roles } from '../common/auth/roles.decorator';
import { RequestUser } from '../auth/jwt.strategy';
import { TriggerSyncDto } from './dto/trigger-sync.dto';
import { UpsertPlatformConnectionDto } from './dto/upsert-platform-connection.dto';
import { PlatformService } from './platform.service';
import { PlatformSyncService } from './sync/platform-sync.service';

@Controller('platform')
export class PlatformController {
  constructor(
    private readonly platformService: PlatformService,
    private readonly platformSyncService: PlatformSyncService,
  ) {}

  @Public()
  @Get('_meta')
  meta() {
    return { module: 'platform', status: 'ready' };
  }

  @Get('connections')
  @Roles('admin')
  listConnections() {
    return this.platformService.listConnections();
  }

  /** 首页分平台筛选用（不含凭证信息） */
  @Get('connection-options')
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  listConnectionOptions() {
    return this.platformService.listConnectionOptions();
  }

  @Get('connection')
  @Roles('admin')
  getConnection() {
    return this.platformService.getConnection();
  }

  @Put('connection')
  @Roles('admin')
  upsertConnection(@Body() body: UpsertPlatformConnectionDto, @CurrentUser() user: RequestUser) {
    return this.platformService.upsertConnection(body, user.id);
  }

  @Post('sync')
  @Roles('admin')
  triggerSync(@Body() body: TriggerSyncDto) {
    return this.platformSyncService.triggerSync(body.jobType, body.connectionId);
  }

  @Get('sync/jobs/:jobId')
  @Roles('admin')
  getSyncJob(@Param('jobId', ParseIntPipe) jobId: number) {
    return this.platformSyncService.getJob(jobId);
  }
}
