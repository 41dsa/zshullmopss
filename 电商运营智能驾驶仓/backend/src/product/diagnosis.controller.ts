import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { RequestUser } from '../auth/jwt.strategy';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { Roles } from '../common/auth/roles.decorator';
import { CreateTaskFromDiagnosisDto } from './dto/create-task-from-diagnosis.dto';
import { PatchDiagnosisDto } from './dto/patch-diagnosis.dto';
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

  @Patch(':reportId')
  @Roles('operator', 'ops_lead', 'admin')
  patch(
    @Param('reportId', ParseIntPipe) reportId: number,
    @CurrentUser() user: RequestUser,
    @Body() body: PatchDiagnosisDto,
  ) {
    return this.diagnosisService.patchDiagnosis(reportId, Number(user.id), body);
  }

  @Post(':reportId/create-task')
  @Roles('operator', 'ops_lead', 'admin')
  createTask(
    @Param('reportId', ParseIntPipe) reportId: number,
    @CurrentUser() user: RequestUser,
    @Body() body: CreateTaskFromDiagnosisDto,
  ) {
    return this.diagnosisService.createTaskFromDiagnosis(reportId, user, body);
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
