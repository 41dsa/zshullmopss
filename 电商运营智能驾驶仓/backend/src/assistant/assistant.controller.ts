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
import { CreateTaskFromMessageDto } from './dto/create-task-from-message.dto';
import { PostMessageDto } from './dto/post-message.dto';

@Controller('assistant')
export class AssistantController {
  constructor(private readonly assistantService: AssistantService) {}

  /** T4-01 波次 E：场景入口可展示的外部专家直聊通道 */
  @Get('external-scenes')
  @Roles('operator', 'ops_lead', 'admin')
  listExternalScenes() {
    return this.assistantService.listExternalScenes();
  }

  @Post('sessions')
  @Roles('operator', 'ops_lead', 'admin')
  createSession(@CurrentUser() user: RequestUser, @Body() body: CreateSessionDto) {
    return this.assistantService.createSession(Number(user.id), body);
  }

  /** 拉取本人会话历史；structuredResult 仅含已通过 evidence 校验的结构 */
  @Get('sessions/:sessionId/messages')
  @Roles('operator', 'ops_lead', 'admin')
  listMessages(
    @CurrentUser() user: RequestUser,
    @Param('sessionId', ParseIntPipe) sessionId: number,
  ) {
    return this.assistantService.listMessages(Number(user.id), sessionId);
  }

  /**
   * 提问/追问：落库 user 消息 → Agent 编排 → 校验 structuredResult → 落库 assistant。
   * 缺 evidence 时 structureStatus=degraded，仅返回纯文本。
   * 外部场景 ext_* 走外部直聊，不走本地 Tool。
   */
  @Post('sessions/:sessionId/messages')
  @Roles('operator', 'ops_lead', 'admin')
  postMessage(
    @CurrentUser() user: RequestUser,
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Body() body: PostMessageDto,
  ) {
    return this.assistantService.postMessage(Number(user.id), sessionId, body.content);
  }

  /**
   * 人工确认后将助手建议转为任务草稿；source=ai_suggestion，不写平台。
   */
  @Post('messages/:messageId/create-task')
  @Roles('operator', 'ops_lead', 'admin')
  createTaskFromMessage(
    @CurrentUser() user: RequestUser,
    @Param('messageId', ParseIntPipe) messageId: number,
    @Body() body: CreateTaskFromMessageDto,
  ) {
    return this.assistantService.createTaskFromMessage(user, messageId, body);
  }
}
