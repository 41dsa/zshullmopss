import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { AllowInternal } from '../common/auth/allow-internal.decorator';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { Roles } from '../common/auth/roles.decorator';
import { RequestUser } from '../auth/jwt.strategy';
import { AgentMarketService } from './agent-market.service';
import { UpdateAgentCatalogDto } from './dto/update-agent-catalog.dto';

@Controller('agent-market')
export class AgentMarketController {
  constructor(private readonly agentMarketService: AgentMarketService) {}

  @Get('agents')
  @Roles('admin', 'ops_lead', 'boss')
  listAgents() {
    return this.agentMarketService.listCatalog();
  }

  /** Worker 协作规划用：已启用且未超配额 */
  @Get('agents/enabled')
  @AllowInternal()
  @Roles('admin', 'ops_lead', 'operator', 'boss')
  listEnabled() {
    return this.agentMarketService.listEnabledForCollab();
  }

  @Patch('agents/:agentCode')
  @Roles('admin')
  updateAgent(
    @Param('agentCode') agentCode: string,
    @Body() body: UpdateAgentCatalogDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.agentMarketService.updateAgent(agentCode, body, user);
  }
}
