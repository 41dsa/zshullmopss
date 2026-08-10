import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'product_write_request' })
export class ProductWriteRequest {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'product_id', type: 'bigint' })
  productId!: string;

  @Column({ name: 'connection_id', type: 'bigint' })
  connectionId!: string;

  @Column({ name: 'action_type', type: 'varchar', length: 32 })
  actionType!: string;

  @Column({ name: 'status', type: 'varchar', length: 32, default: 'preview' })
  status!: string;

  @Column({ name: 'before_json', type: 'jsonb' })
  beforeJson!: Record<string, unknown>;

  @Column({ name: 'after_json', type: 'jsonb' })
  afterJson!: Record<string, unknown>;

  @Column({ name: 'content_item_id', type: 'bigint', nullable: true })
  contentItemId!: string | null;

  @Column({ name: 'adapter_name', type: 'varchar', length: 64, default: 'mock_write' })
  adapterName!: string;

  @Column({ name: 'applied_at', type: 'timestamptz', nullable: true })
  appliedAt!: Date | null;

  @Column({ name: 'rolled_back_at', type: 'timestamptz', nullable: true })
  rolledBackAt!: Date | null;

  @Column({ name: 'created_by', type: 'bigint', nullable: true })
  createdBy!: string | null;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;

  @Column({ name: 'updated_at', type: 'timestamptz', default: () => 'now()' })
  updatedAt!: Date;
}
