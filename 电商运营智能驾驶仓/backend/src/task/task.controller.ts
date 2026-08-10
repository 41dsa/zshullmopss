import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { RequestUser } from '../auth/jwt.strategy';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { Public } from '../common/auth/public.decorator';
import { Roles } from '../common/auth/roles.decorator';
import { ApproveTaskDto } from './dto/approve-task.dto';
import { CreateTaskDto } from './dto/create-task.dto';
import { ListTasksQueryDto } from './dto/list-tasks.query.dto';
import { TaskStatsQueryDto } from './dto/task-stats.query.dto';
import { UpdateTaskStepDto } from './dto/update-task-step.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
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

  @Post(':taskId/approve')
  @Roles('operator', 'ops_lead', 'admin')
  approve(
    @CurrentUser() user: RequestUser,
    @Param('taskId', ParseIntPipe) taskId: number,
    @Body() body: ApproveTaskDto,
  ) {
    return this.taskService.approveTask(user, taskId, body);
  }

  @Patch(':taskId')
  @Roles('operator', 'ops_lead', 'admin')
  update(
    @CurrentUser() user: RequestUser,
    @Param('taskId', ParseIntPipe) taskId: number,
    @Body() body: UpdateTaskDto,
  ) {
    return this.taskService.updateTask(user, taskId, body);
  }

  @Patch(':taskId/steps/:stepId')
  @Roles('operator', 'ops_lead', 'admin')
  updateStep(
    @CurrentUser() user: RequestUser,
    @Param('taskId', ParseIntPipe) taskId: number,
    @Param('stepId', ParseIntPipe) stepId: number,
    @Body() body: UpdateTaskStepDto,
  ) {
    return this.taskService.updateTaskStep(user, taskId, stepId, body.isDone);
  }
}
