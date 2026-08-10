import { Body, Controller, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { RequestUser } from '../auth/jwt.strategy';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { Roles } from '../common/auth/roles.decorator';
import { ContentService } from './content.service';
import { GenerateContentDto } from './dto/generate-content.dto';
import { ListContentsQueryDto } from './dto/list-contents.query.dto';

/**
 * 内容中心 API（设计路径 /contents）。
 * GET 列表/详情；POST generate 支持 title | selling_point | video_script。
 */
@Controller('contents')
export class ContentController {
  constructor(private readonly contentService: ContentService) {}

  /**
   * 内容列表：按类型、商品筛选并分页；附带关联商品名称。
   */
  @Get()
  @Roles('operator', 'ops_lead', 'admin', 'boss')
  list(@Query() query: ListContentsQueryDto) {
    return this.contentService.list({
      contentType: query.contentType,
      productId: query.productId,
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
    });
  }

  /**
   * 内容详情（含关联商品）。
   */
  @Get(':id')
  @Roles('operator', 'ops_lead', 'admin', 'boss')
  getById(@Param('id', ParseIntPipe) id: number) {
    return this.contentService.getById(id);
  }

  /**
   * 基于商品生成内容候选/卖点/短视频分镜并落库；不自动发布到平台。
   */
  @Post('generate')
  @Roles('operator', 'ops_lead', 'admin')
  generate(@CurrentUser() user: RequestUser, @Body() body: GenerateContentDto) {
    return this.contentService.generate(Number(user.id), body);
  }
}
