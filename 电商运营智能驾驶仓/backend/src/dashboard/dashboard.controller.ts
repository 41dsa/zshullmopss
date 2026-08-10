import { Controller, Get, Query } from '@nestjs/common';
import { RequestUser } from '../auth/jwt.strategy';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { Public } from '../common/auth/public.decorator';
import { Roles } from '../common/auth/roles.decorator';
import { TaskService } from '../task/task.service';
import { DashboardService } from './dashboard.service';
import {
  DEFAULT_DIAGNOSIS_HIGHLIGHT_LIMIT,
  DiagnosisHighlightsQueryDto,
} from './dto/diagnosis-highlights.query.dto';
import { OverviewQueryDto } from './dto/overview.query.dto';

@Controller('dashboard')
export class DashboardController {
  constructor(
    private readonly dashboardService: DashboardService,
    private readonly taskService: TaskService,
  ) {}

  @Public()
  @Get('_meta')
  meta() {
    return { module: 'dashboard', status: 'ready' };
  }

  @Get('overview')
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  overview(@Query() query: OverviewQueryDto) {
    return this.dashboardService.getOverview(
      query.compareType ?? 'wow',
      query.connectionId,
    );
  }

  @Get('diagnosis-highlights')
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  diagnosisHighlights(@Query() query: DiagnosisHighlightsQueryDto) {
    return this.dashboardService.listDiagnosisHighlights(
      query.limit ?? DEFAULT_DIAGNOSIS_HIGHLIGHT_LIMIT,
      query.refresh === true,
    );
  }

  @Get('today-tasks')
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  todayTasks(@CurrentUser() user: RequestUser) {
    return this.taskService.listTodayTasks(user);
  }
}
