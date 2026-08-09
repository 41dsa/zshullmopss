import { Body, Controller, Get, Put } from '@nestjs/common';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { Public } from '../common/auth/public.decorator';
import { Roles } from '../common/auth/roles.decorator';
import { RequestUser } from '../auth/jwt.strategy';
import { UpsertPlatformConnectionDto } from './dto/upsert-platform-connection.dto';
import { PlatformService } from './platform.service';

@Controller('platform')
export class PlatformController {
  constructor(private readonly platformService: PlatformService) {}

  @Public()
  @Get('_meta')
  meta() {
    return { module: 'platform', status: 'ready' };
  }

  @Get('connection')
  @Roles('admin')
  getConnection() {
    return this.platformService.getConnection();
  }

  @Put('connection')
  @Roles('admin')
  upsertConnection(@Body() body: UpsertPlatformConnectionDto, @CurrentUser() user: RequestUser) {
    return this.platformService.upsertConnection(body, user.id);
  }
}
