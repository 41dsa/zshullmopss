import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'ad_campaign' })
export class AdCampaign {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'connection_id', type: 'bigint' })
  connectionId!: string;

  @Column({ name: 'product_id', type: 'bigint', nullable: true })
  productId!: string | null;

  @Column({ type: 'varchar', length: 128 })
  name!: string;

  @Column({ type: 'varchar', length: 32, default: 'draft' })
  status!: string;

  @Column({ name: 'daily_budget_cent', type: 'bigint', default: 0 })
  dailyBudgetCent!: string;

  @Column({ name: 'target_roas', type: 'numeric', precision: 10, scale: 2, nullable: true })
  targetRoas!: string | null;

  @Column({
    name: 'mock_realized_roas',
    type: 'numeric',
    precision: 10,
    scale: 2,
    nullable: true,
  })
  mockRealizedRoas!: string | null;

  @Column({ name: 'external_ref', type: 'varchar', length: 64, nullable: true })
  externalRef!: string | null;

  @Column({ name: 'raw_json', type: 'jsonb', nullable: true })
  rawJson!: Record<string, unknown> | null;

  @Column({ name: 'created_by', type: 'bigint', nullable: true })
  createdBy!: string | null;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;

  @Column({ name: 'updated_at', type: 'timestamptz', default: () => 'now()' })
  updatedAt!: Date;
}
