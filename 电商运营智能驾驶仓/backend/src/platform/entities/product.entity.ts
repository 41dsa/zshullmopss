import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'product' })
export class Product {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'connection_id', type: 'bigint' })
  connectionId!: string;

  @Column({ name: 'external_product_id', type: 'varchar', length: 64 })
  externalProductId!: string;

  @Column({ name: 'product_name', type: 'varchar', length: 256 })
  productName!: string;

  @Column({ name: 'category_name', type: 'varchar', length: 128, nullable: true })
  categoryName!: string | null;

  @Column({ name: 'price_cent', type: 'bigint', nullable: true })
  priceCent!: string | null;

  @Column({ name: 'ai_score', type: 'numeric', precision: 5, scale: 2, nullable: true })
  aiScore!: string | null;

  @Column({ name: 'status', type: 'varchar', length: 32, default: 'on_sale' })
  status!: string;

  @Column({ name: 'raw_json', type: 'jsonb', nullable: true })
  rawJson!: Record<string, unknown> | null;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;

  @Column({ name: 'updated_at', type: 'timestamptz', default: () => 'now()' })
  updatedAt!: Date;
}
