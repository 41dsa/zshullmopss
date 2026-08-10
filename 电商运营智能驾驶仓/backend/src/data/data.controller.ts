import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { AllowInternal } from '../common/auth/allow-internal.decorator';
import { Public } from '../common/auth/public.decorator';
import { Roles } from '../common/auth/roles.decorator';
import { DataRangeQueryDto } from './dto/data-range.query.dto';
import { DataService } from './data.service';

@Controller('data')
export class DataController {
  constructor(private readonly dataService: DataService) {}

  @Public()
  @Get('_meta')
  meta() {
    return { module: 'data', status: 'ready' };
  }

  @Get('sales')
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  @AllowInternal()
  listSales(@Query() query: DataRangeQueryDto) {
    return this.dataService.listSales(query.startDate, query.endDate, query.productId);
  }

  @Get('orders')
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  @AllowInternal()
  listOrders(@Query() query: DataRangeQueryDto) {
    return this.dataService.listOrders(query.startDate, query.endDate);
  }

  @Get('traffic')
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  @AllowInternal()
  listTraffic(@Query() query: DataRangeQueryDto) {
    return this.dataService.listTraffic(query.startDate, query.endDate, query.productId);
  }

  @Get('products/:productId')
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  @AllowInternal()
  getProduct(@Param('productId', ParseIntPipe) productId: number) {
    return this.dataService.getProduct(productId);
  }
}
