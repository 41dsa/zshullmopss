import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'order_daily_stat' })
export class OrderDailyStat {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'connection_id', type: 'bigint' })
  connectionId!: string;

  @Column({ name: 'stat_date', type: 'date' })
  statDate!: string;

  @Column({ name: 'order_count', type: 'bigint', default: 0 })
  orderCount!: string;

  @Column({ name: 'avg_order_value_cent', type: 'bigint', nullable: true })
  avgOrderValueCent!: string | null;

  @Column({ name: 'data_updated_at', type: 'timestamptz', default: () => 'now()' })
  dataUpdatedAt!: Date;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
