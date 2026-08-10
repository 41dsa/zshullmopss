import { Body, Controller, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { Roles } from '../common/auth/roles.decorator';
import { RequestUser } from '../auth/jwt.strategy';
import { AdWriteService } from './ad-write.service';
import { CreateAdWritePreviewDto } from './dto/create-ad-write-preview.dto';

@Controller('ads')
export class AdsController {
  constructor(private readonly adWriteService: AdWriteService) {}

  @Get('write-policy')
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  getPolicy() {
    return this.adWriteService.getPolicy();
  }

  @Get('campaigns')
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  listCampaigns(@Query('take') take?: string) {
    return this.adWriteService.listCampaigns(take ? Number(take) : 50);
  }

  @Get('writes')
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  listWrites(@Query('take') take?: string) {
    return this.adWriteService.listWrites(take ? Number(take) : 30);
  }

  @Post('writes/preview')
  @Roles('operator', 'ops_lead', 'admin')
  createPreview(
    @CurrentUser() user: RequestUser,
    @Body() body: CreateAdWritePreviewDto,
  ) {
    return this.adWriteService.createPreview(user, body);
  }

  @Post('writes/:requestId/apply')
  @Roles('ops_lead', 'admin')
  apply(
    @CurrentUser() user: RequestUser,
    @Param('requestId', ParseIntPipe) requestId: number,
  ) {
    return this.adWriteService.apply(requestId, user);
  }

  @Post('writes/:requestId/rollback')
  @Roles('ops_lead', 'admin')
  rollback(
    @CurrentUser() user: RequestUser,
    @Param('requestId', ParseIntPipe) requestId: number,
  ) {
    return this.adWriteService.rollback(requestId, user);
  }
}
