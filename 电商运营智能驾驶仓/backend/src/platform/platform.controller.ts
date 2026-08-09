import { Controller, Get } from '@nestjs/common';
import { Public } from '../common/auth/public.decorator';

/** Platform 模块占位控制器；业务接口在后续功能任务中实现 */
@Controller('platform')
export class PlatformController {
  @Public()
  @Get('_meta')
  meta() {
    return { module: 'platform', status: 'scaffold' };
  }
}
