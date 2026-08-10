import { Body, Controller, Post } from '@nestjs/common';
import { RequestUser } from '../auth/jwt.strategy';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { Roles } from '../common/auth/roles.decorator';
import { AssistantService } from './assistant.service';
import { CreateSessionDto } from './dto/create-session.dto';

@Controller('assistant')
export class AssistantController {
  constructor(private readonly assistantService: AssistantService) {}

  @Post('sessions')
  @Roles('operator', 'ops_lead', 'admin')
  createSession(@CurrentUser() user: RequestUser, @Body() body: CreateSessionDto) {
    return this.assistantService.createSession(Number(user.id), body);
  }
}
