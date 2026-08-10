import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** 内容中心生成结果；一次生成任务一行，content_text 存批量 JSON（v:1,texts[]） */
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

  /** 一次生成内的条目数（标题候选数 / 卖点数 / 分镜数 / 详情段落数） */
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

  /** 同商品同类型递增版本号，便于对比 */
  @Column({ name: 'version_no', type: 'int', default: 1 })
  versionNo!: number;

  /** pending | adopted | rejected */
  @Column({ name: 'adoption_status', type: 'varchar', length: 16, default: 'pending' })
  adoptionStatus!: string;

  @Column({ name: 'template_code', type: 'varchar', length: 64, nullable: true })
  templateCode!: string | null;

  @Column({ name: 'tone_code', type: 'varchar', length: 32, nullable: true })
  toneCode!: string | null;

  @Column({ name: 'adopted_at', type: 'timestamptz', nullable: true })
  adoptedAt!: Date | null;

  @Column({ name: 'adopted_by', type: 'bigint', nullable: true })
  adoptedBy!: string | null;
}
