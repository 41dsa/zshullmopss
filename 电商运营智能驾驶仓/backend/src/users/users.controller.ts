import { Body, Controller, Get, Param, ParseIntPipe, Put, Query } from '@nestjs/common';
import { Public } from '../common/auth/public.decorator';
import { Roles } from '../common/auth/roles.decorator';
import { ListUsersQueryDto } from './dto/list-users.query.dto';
import { UpdateUserRolesDto } from './dto/update-user-roles.dto';
import { UsersService } from './users.service';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Public()
  @Get('_meta')
  meta() {
    return { module: 'users', status: 'ready' };
  }

  @Get()
  @Roles('ops_lead', 'admin')
  list(@Query() query: ListUsersQueryDto) {
    return this.usersService.listUsers({
      keyword: query.keyword,
      page: query.page,
      pageSize: query.pageSize,
    });
  }

  @Put(':userId/roles')
  @Roles('admin')
  updateRoles(
    @Param('userId', ParseIntPipe) userId: number,
    @Body() body: UpdateUserRolesDto,
  ) {
    return this.usersService.updateUserRoles(userId, body.roleCodes);
  }
}
