import { Body, Controller, Get, Param, ParseIntPipe, Post, Query } from '@nestjs/common';
import { RequestUser } from '../auth/jwt.strategy';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { Public } from '../common/auth/public.decorator';
import { Roles } from '../common/auth/roles.decorator';
import { DiagnosisService } from './diagnosis.service';
import { CreateDiagnosisDto } from './dto/create-diagnosis.dto';
import { CreateProductWritePreviewDto } from './dto/create-product-write-preview.dto';
import { ListDiagnosesQueryDto } from './dto/list-diagnoses.query.dto';
import { ListProductsQueryDto } from './dto/list-products.query.dto';
import { ProductDetailQueryDto } from './dto/product-detail.query.dto';
import { ProductWriteService } from './product-write.service';
import { ProductService } from './product.service';

@Controller('products')
export class ProductController {
  constructor(
    private readonly productService: ProductService,
    private readonly diagnosisService: DiagnosisService,
    private readonly productWriteService: ProductWriteService,
  ) {}

  @Public()
  @Get('_meta')
  meta() {
    return { module: 'products', status: 'ready' };
  }

  @Get('write-policy')
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  writePolicy() {
    return this.productWriteService.getPolicy();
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

  @Get(':productId/diagnoses')
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  listDiagnoses(
    @Param('productId', ParseIntPipe) productId: number,
    @Query() query: ListDiagnosesQueryDto,
  ) {
    return this.diagnosisService.listDiagnoses(
      productId,
      query.page ?? 1,
      query.pageSize ?? 20,
    );
  }

  @Post(':productId/diagnoses')
  @Roles('operator', 'ops_lead', 'admin')
  createDiagnosis(
    @Param('productId', ParseIntPipe) productId: number,
    @CurrentUser() user: RequestUser,
    @Body() body: CreateDiagnosisDto,
  ) {
    return this.diagnosisService.createDiagnosis(productId, Number(user.id), {
      rangeStart: body.rangeStart,
      rangeEnd: body.rangeEnd,
      forceRefresh: body.forceRefresh ?? false,
    });
  }

  @Get(':productId/writes')
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  listWrites(@Param('productId', ParseIntPipe) productId: number) {
    return this.productWriteService.listByProduct(productId);
  }

  @Post(':productId/writes/preview')
  @Roles('operator', 'ops_lead', 'admin')
  previewWrite(
    @Param('productId', ParseIntPipe) productId: number,
    @CurrentUser() user: RequestUser,
    @Body() body: CreateProductWritePreviewDto,
  ) {
    return this.productWriteService.createPreview(productId, user, body);
  }

  @Post(':productId/writes/:requestId/apply')
  @Roles('ops_lead', 'admin')
  applyWrite(
    @Param('productId', ParseIntPipe) productId: number,
    @Param('requestId', ParseIntPipe) requestId: number,
    @CurrentUser() user: RequestUser,
  ) {
    return this.productWriteService.apply(productId, requestId, user);
  }

  @Post(':productId/writes/:requestId/rollback')
  @Roles('ops_lead', 'admin')
  rollbackWrite(
    @Param('productId', ParseIntPipe) productId: number,
    @Param('requestId', ParseIntPipe) requestId: number,
    @CurrentUser() user: RequestUser,
  ) {
    return this.productWriteService.rollback(productId, requestId, user);
  }

  @Get(':productId')
  @Roles('operator', 'ops_lead', 'boss', 'admin')
  detail(
    @Param('productId', ParseIntPipe) productId: number,
    @Query() query: ProductDetailQueryDto,
  ) {
    return this.productService.getProductDetail(productId, {
      startDate: query.startDate,
      endDate: query.endDate,
    });
  }
}
