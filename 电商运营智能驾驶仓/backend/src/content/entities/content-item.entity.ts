import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** 内容中心生成结果；标题类同一批次用 variant_no 区分候选 */
@Entity({ name: 'content_item' })
export class ContentItem {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'product_id', type: 'bigint' })
  productId!: string;

  @Column({ name: 'content_type', type: 'varchar', length: 32 })
  contentType!: string;

  @Column({ name: 'content_text', type: 'text' })
  contentText!: string;

  @Column({ name: 'variant_no', type: 'smallint', default: 1 })
  variantNo!: number;

  @Column({ type: 'varchar', length: 32 })
  source!: string;

  @Column({ name: 'diagnosis_report_id', type: 'bigint', nullable: true })
  diagnosisReportId!: string | null;

  @Column({ name: 'created_by', type: 'bigint', nullable: true })
  createdBy!: string | null;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
