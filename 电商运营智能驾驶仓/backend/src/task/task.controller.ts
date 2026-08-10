import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { RequestUser } from '../auth/jwt.strategy';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { Public } from '../common/auth/public.decorator';
import { Roles } from '../common/auth/roles.decorator';
import { CreateTaskDto } from './dto/create-task.dto';
import { ListTasksQueryDto } from './dto/list-tasks.query.dto';
import { TaskStatsQueryDto } from './dto/task-stats.query.dto';
import { TaskService } from './task.service';

@Controller('tasks')
export class TaskController {
  constructor(private readonly taskService: TaskService) {}

  @Public()
  @Get('_meta')
  meta() {
    return { module: 'tasks', status: 'ready' };
  }

  @Get('stats')
  @Roles('operator', 'ops_lead', 'admin')
  stats(@CurrentUser() user: RequestUser, @Query() query: TaskStatsQueryDto) {
    return this.taskService.getTaskStats(user, query.scope ?? 'self');
  }

  @Get()
  @Roles('operator', 'ops_lead', 'admin')
  list(@CurrentUser() user: RequestUser, @Query() query: ListTasksQueryDto) {
    return this.taskService.listTasks(user, {
      status: query.status,
      source: query.source,
      assigneeId: query.assigneeId,
      page: query.page,
      pageSize: query.pageSize,
    });
  }

  @Get(':taskId')
  @Roles('operator', 'ops_lead', 'admin')
  detail(
    @CurrentUser() user: RequestUser,
    @Param('taskId', ParseIntPipe) taskId: number,
  ) {
    return this.taskService.getTaskById(user, taskId);
  }

  @Post()
  @Roles('operator', 'ops_lead', 'admin')
  create(@CurrentUser() user: RequestUser, @Body() body: CreateTaskDto) {
    return this.taskService.createManualTask(user, body);
  }
}
