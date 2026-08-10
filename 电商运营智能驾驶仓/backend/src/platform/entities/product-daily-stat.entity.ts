import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'product_daily_stat' })
export class ProductDailyStat {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'product_id', type: 'bigint' })
  productId!: string;

  @Column({ name: 'stat_date', type: 'date' })
  statDate!: string;

  @Column({ name: 'sales_amount_cent', type: 'bigint', default: 0 })
  salesAmountCent!: string;

  @Column({ name: 'sales_qty', type: 'bigint', default: 0 })
  salesQty!: string;

  @Column({ name: 'conversion_rate', type: 'numeric', precision: 8, scale: 4, nullable: true })
  conversionRate!: string | null;

  @Column({ name: 'search_traffic', type: 'bigint', nullable: true })
  searchTraffic!: string | null;

  @Column({ name: 'click_rate', type: 'numeric', precision: 8, scale: 4, nullable: true })
  clickRate!: string | null;

  @Column({ name: 'trend_flag', type: 'varchar', length: 8, nullable: true })
  trendFlag!: string | null;

  @Column({ name: 'data_updated_at', type: 'timestamptz', default: () => 'now()' })
  dataUpdatedAt!: Date;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
