import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { RequestUser } from '../auth/jwt.strategy';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { Roles } from '../common/auth/roles.decorator';
import { AssistantService } from './assistant.service';
import { CreateSessionDto } from './dto/create-session.dto';
import { PostMessageDto } from './dto/post-message.dto';

@Controller('assistant')
export class AssistantController {
  constructor(private readonly assistantService: AssistantService) {}

  @Post('sessions')
  @Roles('operator', 'ops_lead', 'admin')
  createSession(@CurrentUser() user: RequestUser, @Body() body: CreateSessionDto) {
    return this.assistantService.createSession(Number(user.id), body);
  }

  @Get('sessions/:sessionId/messages')
  @Roles('operator', 'ops_lead', 'admin')
  listMessages(
    @CurrentUser() user: RequestUser,
    @Param('sessionId', ParseIntPipe) sessionId: number,
  ) {
    return this.assistantService.listMessages(Number(user.id), sessionId);
  }

  @Post('sessions/:sessionId/messages')
  @Roles('operator', 'ops_lead', 'admin')
  postMessage(
    @CurrentUser() user: RequestUser,
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Body() body: PostMessageDto,
  ) {
    return this.assistantService.postMessage(Number(user.id), sessionId, body.content);
  }
}
