import { Controller, Get } from '@nestjs/common';
import { Public } from '../common/auth/public.decorator';

/** Assistant 模块占位控制器；业务接口在后续功能任务中实现 */
@Controller('assistant')
export class AssistantController {
  @Public()
  @Get('_meta')
  meta() {
    return { module: 'assistant', status: 'scaffold' };
  }
}
