import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import { AllowInternal } from '../common/auth/allow-internal.decorator';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { Public } from '../common/auth/public.decorator';
import { Roles } from '../common/auth/roles.decorator';
import { RequestUser } from '../auth/jwt.strategy';
import { ListAuditLogsQueryDto } from './dto/list-audit-logs.query.dto';
import { UpsertAiConfigDto } from './dto/upsert-ai-config.dto';
import { SettingsService } from './settings.service';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Public()
  @Get('_meta')
  meta() {
    return { module: 'settings', status: 'ready' };
  }

  @Get('ai-config')
  @Roles('admin')
  listAiConfig() {
    return this.settingsService.listAiConfig();
  }

  /** Worker 拉取明文运行时配置（含 apiKey）；仅内部 Token */
  @Get('ai-config/runtime')
  @Roles('admin')
  @AllowInternal()
  getAiRuntime() {
    return this.settingsService.getAiRuntime();
  }

  @Put('ai-config')
  @Roles('admin')
  upsertAiConfig(@Body() body: UpsertAiConfigDto, @CurrentUser() user: RequestUser) {
    return this.settingsService.upsertAiConfig(body, user.id);
  }

  @Get('audit-logs')
  @Roles('admin')
  listAuditLogs(@Query() query: ListAuditLogsQueryDto) {
    return this.settingsService.listAuditLogs(query);
  }
}
