import { Body, Controller, Post } from '@nestjs/common';
import { RequestUser } from '../auth/jwt.strategy';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { Roles } from '../common/auth/roles.decorator';
import { ContentService } from './content.service';
import { GenerateContentDto } from './dto/generate-content.dto';

/**
 * 内容中心 API（设计路径 /contents）。
 * MVP：POST generate 仅支持 contentType=title。
 */
@Controller('contents')
export class ContentController {
  constructor(private readonly contentService: ContentService) {}

  /**
   * 基于商品生成内容候选并落库；不自动发布到平台。
   */
  @Post('generate')
  @Roles('operator', 'ops_lead', 'admin')
  generate(@CurrentUser() user: RequestUser, @Body() body: GenerateContentDto) {
    return this.contentService.generate(Number(user.id), body);
  }
}
