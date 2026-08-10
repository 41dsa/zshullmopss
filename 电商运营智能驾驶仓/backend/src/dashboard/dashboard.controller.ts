import { Controller, Get, Query } from '@nestjs/common';
import { Public } from '../common/auth/public.decorator';
import { Roles } from '../common/auth/roles.decorator';
import { DashboardService } from './dashboard.service';
import { OverviewQueryDto } from './dto/overview.query.dto';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Public()
  @Get('_meta')
  meta() {
    return { module: 'dashboard', status: 'ready' };
  }

  @Get('overview')
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  overview(@Query() query: OverviewQueryDto) {
    return this.dashboardService.getOverview(query.compareType ?? 'wow');
  }
}
