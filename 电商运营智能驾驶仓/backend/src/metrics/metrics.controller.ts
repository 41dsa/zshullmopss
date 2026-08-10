import { Controller, Get } from '@nestjs/common';
import { Public } from '../common/auth/public.decorator';
import { MetricsService } from './metrics.service';

@Controller('metrics')
export class MetricsController {
  constructor(private readonly metricsService: MetricsService) {}

  @Public()
  @Get('_meta')
  meta() {
    return { module: 'metrics', status: 'ready' };
  }

  /** 已登录可查：无额外角色限制（走全局 JwtAuthGuard） */
  @Get('definitions')
  listDefinitions() {
    return this.metricsService.listDefinitions();
  }
}
