import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { Roles } from '../common/auth/roles.decorator';
import { DiagnosisService } from './diagnosis.service';

@Controller('diagnoses')
export class DiagnosisController {
  constructor(private readonly diagnosisService: DiagnosisService) {}

  @Get(':reportId')
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  get(@Param('reportId', ParseIntPipe) reportId: number) {
    return this.diagnosisService.getDiagnosis(reportId);
  }
}
