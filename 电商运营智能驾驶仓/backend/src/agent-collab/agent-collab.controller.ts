import { Body, Controller, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { Roles } from '../common/auth/roles.decorator';
import { RequestUser } from '../auth/jwt.strategy';
import { AgentCollabService } from './agent-collab.service';
import { CreateAgentCollabRunDto } from './dto/create-agent-collab-run.dto';

@Controller('agent-collab')
export class AgentCollabController {
  constructor(private readonly agentCollabService: AgentCollabService) {}

  @Get('policy')
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  getPolicy() {
    return this.agentCollabService.getPolicy();
  }

  @Get('runs')
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  listRuns(@Query('take') take?: string) {
    return this.agentCollabService.listRuns(take ? Number(take) : 20);
  }

  @Get('runs/:runId')
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  getRun(@Param('runId', ParseIntPipe) runId: number) {
    return this.agentCollabService.getRun(runId);
  }

  @Post('runs')
  @Roles('operator', 'ops_lead', 'admin')
  createRun(@CurrentUser() user: RequestUser, @Body() body: CreateAgentCollabRunDto) {
    return this.agentCollabService.createRun(user, body);
  }
}
