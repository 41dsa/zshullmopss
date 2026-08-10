import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PRODUCT_METRICS_LOOKBACK_DAYS } from '../data/data.service';
import { Product } from '../platform/entities/product.entity';
import { ProductSortBy } from './dto/list-products.query.dto';

export interface ProductListItemView {
  id: number;
  externalProductId: string;
  productName: string;
  categoryName: string | null;
  salesAmount: number;
  salesQty: number;
  conversionRate: number | null;
  trendFlag: string | null;
  aiScore: number | null;
  price: number | null;
  status: string;
}

@Injectable()
export class ProductService {
  constructor(
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
  ) {}

  async listProducts(params: {
    keyword?: string;
    sortBy: ProductSortBy;
    order: 'asc' | 'desc';
    startDate?: string;
    endDate?: string;
    page: number;
    pageSize: number;
  }): Promise<{ list: ProductListItemView[]; total: number; dataUpdatedAt: string | null }> {
    const { startDate, endDate } = resolveRange(params.startDate, params.endDate);
    assertDateOrder(startDate, endDate);

    const page = Math.max(1, params.page);
    const pageSize = Math.min(100, Math.max(1, params.pageSize));
    const sortBy = params.sortBy;
    const order = params.order === 'asc' ? 'ASC' : 'DESC';

    const baseQb = this.productRepository
      .createQueryBuilder('p')
      .leftJoin(
        'product_daily_stat',
        's',
        's.product_id = p.id AND s.stat_date BETWEEN :startDate AND :endDate',
        { startDate, endDate },
      );

    const keyword = params.keyword?.trim();
    if (keyword) {
      baseQb.andWhere(
        '(p.product_name ILIKE :kw OR p.external_product_id ILIKE :kw OR COALESCE(p.category_name, \'\') ILIKE :kw)',
        { kw: `%${keyword}%` },
      );
    }

    const totalRow = await baseQb
      .clone()
      .select('COUNT(DISTINCT p.id)', 'cnt')
      .getRawOne<{ cnt: string }>();
    const total = Number(totalRow?.cnt ?? 0);

    const sortColumn =
      sortBy === 'salesQty'
        ? 'sales_qty'
        : sortBy === 'aiScore'
          ? 'ai_score'
          : 'sales_amount';

    const rows = await baseQb
      .clone()
      .select('p.id', 'id')
      .addSelect('p.external_product_id', 'external_product_id')
      .addSelect('p.product_name', 'product_name')
      .addSelect('p.category_name', 'category_name')
      .addSelect('p.price_cent', 'price_cent')
      .addSelect('p.ai_score', 'ai_score')
      .addSelect('p.status', 'status')
      .addSelect('COALESCE(SUM(s.sales_amount_cent), 0)', 'sales_amount')
      .addSelect('COALESCE(SUM(s.sales_qty), 0)', 'sales_qty')
      .addSelect('AVG(s.conversion_rate)', 'conversion_rate')
      .addSelect('MAX(s.data_updated_at)', 'metrics_updated_at')
      .addSelect('MAX(p.updated_at)', 'product_updated_at')
      .addSelect(
        `(SELECT s2.trend_flag
          FROM product_daily_stat s2
          WHERE s2.product_id = p.id
            AND s2.stat_date BETWEEN :startDate AND :endDate
          ORDER BY s2.stat_date DESC
          LIMIT 1)`,
        'trend_flag',
      )
      .groupBy('p.id')
      .orderBy(sortColumn, order, 'NULLS LAST')
      .addOrderBy('p.id', 'ASC')
      .offset((page - 1) * pageSize)
      .limit(pageSize)
      .getRawMany<{
        id: string;
        external_product_id: string;
        product_name: string;
        category_name: string | null;
        price_cent: string | null;
        ai_score: string | null;
        status: string;
        sales_amount: string;
        sales_qty: string;
        conversion_rate: string | null;
        trend_flag: string | null;
        metrics_updated_at: Date | string | null;
        product_updated_at: Date | string | null;
      }>();

    const list = rows.map((row) => ({
      id: Number(row.id),
      externalProductId: row.external_product_id,
      productName: row.product_name,
      categoryName: row.category_name,
      salesAmount: Number(row.sales_amount ?? 0),
      salesQty: Number(row.sales_qty ?? 0),
      conversionRate: row.conversion_rate == null ? null : Number(row.conversion_rate),
      trendFlag: row.trend_flag,
      aiScore: row.ai_score == null ? null : Number(row.ai_score),
      price: row.price_cent == null ? null : Number(row.price_cent),
      status: row.status,
    }));

    const updatedCandidates = rows
      .flatMap((row) => [row.metrics_updated_at, row.product_updated_at])
      .filter((value): value is Date | string => value != null)
      .map((value) => (value instanceof Date ? value.toISOString() : new Date(value).toISOString()));

    return {
      list,
      total,
      dataUpdatedAt: maxIso(updatedCandidates),
    };
  }
}

function resolveRange(startDate?: string, endDate?: string): { startDate: string; endDate: string } {
  if (startDate && endDate) {
    return { startDate, endDate };
  }
  if (startDate || endDate) {
    throw new BadRequestException('startDate 与 endDate 需同时提供');
  }
  const end = new Date();
  end.setUTCHours(0, 0, 0, 0);
  const start = new Date(end);
  start.setUTCDate(end.getUTCDate() - (PRODUCT_METRICS_LOOKBACK_DAYS - 1));
  return {
    startDate: start.toISOString().slice(0, 10),
    endDate: end.toISOString().slice(0, 10),
  };
}

function assertDateOrder(startDate: string, endDate: string): void {
  if (startDate > endDate) {
    throw new BadRequestException('startDate 不能晚于 endDate');
  }
  const start = new Date(`${startDate}T00:00:00.000Z`);
  const end = new Date(`${endDate}T00:00:00.000Z`);
  const days = Math.floor((end.getTime() - start.getTime()) / 86_400_000) + 1;
  if (days > 93) {
    throw new BadRequestException('日期范围不能超过 93 天');
  }
}

function maxIso(values: string[]): string | null {
  if (values.length === 0) return null;
  return values.reduce((latest, current) => (current > latest ? current : latest));
}
