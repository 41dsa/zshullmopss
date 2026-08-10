import { Controller, Get, Param, ParseIntPipe, Post } from '@nestjs/common';
import { RequestUser } from '../auth/jwt.strategy';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { Roles } from '../common/auth/roles.decorator';
import { DiagnosisService } from './diagnosis.service';
import { OptimizationPlanService } from './optimization-plan.service';

@Controller('diagnoses')
export class DiagnosisController {
  constructor(
    private readonly diagnosisService: DiagnosisService,
    private readonly optimizationPlanService: OptimizationPlanService,
  ) {}

  @Get(':reportId')
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  get(@Param('reportId', ParseIntPipe) reportId: number) {
    return this.diagnosisService.getDiagnosis(reportId);
  }

  @Post(':reportId/optimization-plans')
  @Roles('operator', 'ops_lead', 'admin')
  createOptimizationPlan(
    @Param('reportId', ParseIntPipe) reportId: number,
    @CurrentUser() user: RequestUser,
  ) {
    return this.optimizationPlanService.createFromDiagnosis(reportId, Number(user.id));
  }
}
