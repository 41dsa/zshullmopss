import { Body, Controller, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { Roles } from '../common/auth/roles.decorator';
import { RequestUser } from '../auth/jwt.strategy';
import { AutoExecService } from './auto-exec.service';
import { CreateAutoExecRunDto } from './dto/create-auto-exec-run.dto';

@Controller('auto-exec')
export class AutoExecController {
  constructor(private readonly autoExecService: AutoExecService) {}

  @Get('policy')
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  getPolicy() {
    return this.autoExecService.getPolicy();
  }

  @Get('runs')
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  listRuns(@Query('take') take?: string) {
    return this.autoExecService.listRuns(take ? Number(take) : 30);
  }

  @Post('runs')
  @Roles('ops_lead', 'admin')
  createRun(@CurrentUser() user: RequestUser, @Body() body: CreateAutoExecRunDto) {
    return this.autoExecService.createRun(user, body);
  }

  @Post('runs/:runId/confirm')
  @Roles('ops_lead', 'admin')
  confirm(
    @CurrentUser() user: RequestUser,
    @Param('runId', ParseIntPipe) runId: number,
  ) {
    return this.autoExecService.confirmRun(runId, user);
  }
}
