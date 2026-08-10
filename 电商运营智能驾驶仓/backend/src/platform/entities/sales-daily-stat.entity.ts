import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'sales_daily_stat' })
export class SalesDailyStat {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'connection_id', type: 'bigint' })
  connectionId!: string;

  @Column({ name: 'stat_date', type: 'date' })
  statDate!: string;

  @Column({ name: 'gmv_cent', type: 'bigint', default: 0 })
  gmvCent!: string;

  @Column({ name: 'gross_profit_cent', type: 'bigint', default: 0 })
  grossProfitCent!: string;

  @Column({ name: 'product_sales_qty', type: 'bigint', default: 0 })
  productSalesQty!: string;

  @Column({ name: 'data_updated_at', type: 'timestamptz', default: () => 'now()' })
  dataUpdatedAt!: Date;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
