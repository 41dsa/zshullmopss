import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'competitor_snapshot' })
export class CompetitorSnapshot {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'product_id', type: 'bigint' })
  productId!: string;

  @Column({ name: 'competitor_name', type: 'varchar', length: 128, nullable: true })
  competitorName!: string | null;

  @Column({ name: 'competitor_price_cent', type: 'bigint', nullable: true })
  competitorPriceCent!: string | null;

  @Column({ name: 'snapshot_json', type: 'jsonb', nullable: true })
  snapshotJson!: Record<string, unknown> | null;

  @Column({ name: 'captured_at', type: 'timestamptz', default: () => 'now()' })
  capturedAt!: Date;
}
