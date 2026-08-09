import { Controller, Get } from '@nestjs/common';
import { Public } from '../common/auth/public.decorator';

/** Product 模块占位控制器；业务接口在后续功能任务中实现 */
@Controller('product')
export class ProductController {
  @Public()
  @Get('_meta')
  meta() {
    return { module: 'product', status: 'scaffold' };
  }
}
