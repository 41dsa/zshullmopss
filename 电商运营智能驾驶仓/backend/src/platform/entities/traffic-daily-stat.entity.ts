import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'traffic_daily_stat' })
export class TrafficDailyStat {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'connection_id', type: 'bigint' })
  connectionId!: string;

  @Column({ name: 'stat_date', type: 'date' })
  statDate!: string;

  @Column({ name: 'pv', type: 'bigint', default: 0 })
  pv!: string;

  @Column({ name: 'uv', type: 'bigint', nullable: true })
  uv!: string | null;

  @Column({ name: 'search_traffic', type: 'bigint', nullable: true })
  searchTraffic!: string | null;

  @Column({ name: 'click_count', type: 'bigint', nullable: true })
  clickCount!: string | null;

  @Column({ name: 'data_updated_at', type: 'timestamptz', default: () => 'now()' })
  dataUpdatedAt!: Date;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
