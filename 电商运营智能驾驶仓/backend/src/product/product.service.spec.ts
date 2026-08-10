import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { Product } from '../platform/entities/product.entity';
import { ProductService } from './product.service';

describe('ProductService', () => {
  const qb = {
    leftJoin: jest.fn(),
    andWhere: jest.fn(),
    clone: jest.fn(),
    select: jest.fn(),
    addSelect: jest.fn(),
    groupBy: jest.fn(),
    orderBy: jest.fn(),
    addOrderBy: jest.fn(),
    offset: jest.fn(),
    limit: jest.fn(),
    getRawOne: jest.fn<() => Promise<{ cnt: string }>>(),
    getRawMany: jest.fn<() => Promise<unknown[]>>(),
  };

  const productRepository = {
    createQueryBuilder: jest.fn(() => qb),
  };

  let service: ProductService;

  beforeEach(() => {
    jest.clearAllMocks();
    qb.leftJoin.mockReturnValue(qb);
    qb.andWhere.mockReturnValue(qb);
    qb.clone.mockReturnValue(qb);
    qb.select.mockReturnValue(qb);
    qb.addSelect.mockReturnValue(qb);
    qb.groupBy.mockReturnValue(qb);
    qb.orderBy.mockReturnValue(qb);
    qb.addOrderBy.mockReturnValue(qb);
    qb.offset.mockReturnValue(qb);
    qb.limit.mockReturnValue(qb);
    qb.getRawOne.mockResolvedValue({ cnt: '2' });
    qb.getRawMany.mockResolvedValue([
      {
        id: '3',
        external_product_id: 'MOCK-1003',
        product_name: '羽绒服',
        category_name: '服饰',
        price_cent: '29900',
        ai_score: '88',
        status: 'on_sale',
        sales_amount: '9000',
        sales_qty: '30',
        conversion_rate: '0.04',
        trend_flag: 'up',
        metrics_updated_at: new Date('2026-08-10T01:00:00.000Z'),
        product_updated_at: new Date('2026-08-10T00:00:00.000Z'),
      },
      {
        id: '2',
        external_product_id: 'MOCK-1002',
        product_name: '耳机',
        category_name: '数码',
        price_cent: '15900',
        ai_score: '72',
        status: 'on_sale',
        sales_amount: '5000',
        sales_qty: '20',
        conversion_rate: '0.03',
        trend_flag: 'flat',
        metrics_updated_at: null,
        product_updated_at: new Date('2026-08-09T00:00:00.000Z'),
      },
    ]);
    service = new ProductService(productRepository as unknown as Repository<Product>);
  });

  it('lists products with default salesAmount sort', async () => {
    const result = await service.listProducts({
      sortBy: 'salesAmount',
      order: 'desc',
      page: 1,
      pageSize: 20,
    });
    expect(result.total).toBe(2);
    expect(result.list[0]?.id).toBe(3);
    expect(result.list[0]?.salesAmount).toBe(9000);
    expect(result.list[0]?.aiScore).toBe(88);
    expect(qb.orderBy).toHaveBeenCalledWith('sales_amount', 'DESC', 'NULLS LAST');
  });

  it('orders by salesQty and aiScore', async () => {
    await service.listProducts({
      sortBy: 'salesQty',
      order: 'asc',
      page: 1,
      pageSize: 10,
    });
    expect(qb.orderBy).toHaveBeenCalledWith('sales_qty', 'ASC', 'NULLS LAST');

    await service.listProducts({
      sortBy: 'aiScore',
      order: 'desc',
      page: 1,
      pageSize: 10,
    });
    expect(qb.orderBy).toHaveBeenCalledWith('ai_score', 'DESC', 'NULLS LAST');
  });

  it('rejects incomplete date range', async () => {
    await expect(
      service.listProducts({
        sortBy: 'salesAmount',
        order: 'desc',
        startDate: '2026-08-01',
        page: 1,
        pageSize: 20,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
