import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'optimization_plan' })
export class OptimizationPlan {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'diagnosis_report_id', type: 'bigint' })
  diagnosisReportId!: string;

  @Column({ name: 'product_id', type: 'bigint' })
  productId!: string;

  @Column({ name: 'plan_title', type: 'varchar', length: 256 })
  planTitle!: string;

  @Column({ name: 'plan_content_json', type: 'jsonb' })
  planContentJson!: Record<string, unknown> | unknown[];

  @Column({ name: 'created_by', type: 'bigint', nullable: true })
  createdBy!: string | null;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
