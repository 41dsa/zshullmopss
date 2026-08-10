import { Controller, Get, Query } from '@nestjs/common';
import { Public } from '../common/auth/public.decorator';
import { Roles } from '../common/auth/roles.decorator';
import { ListProductsQueryDto } from './dto/list-products.query.dto';
import { ProductService } from './product.service';

@Controller('products')
export class ProductController {
  constructor(private readonly productService: ProductService) {}

  @Public()
  @Get('_meta')
  meta() {
    return { module: 'products', status: 'ready' };
  }

  @Get()
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  list(@Query() query: ListProductsQueryDto) {
    return this.productService.listProducts({
      keyword: query.keyword,
      sortBy: query.sortBy ?? 'salesAmount',
      order: query.order ?? 'desc',
      startDate: query.startDate,
      endDate: query.endDate,
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
    });
  }
}
