import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'diagnosis_report' })
export class DiagnosisReport {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'product_id', type: 'bigint' })
  productId!: string;

  @Column({ name: 'range_start', type: 'date', nullable: true })
  rangeStart!: string | null;

  @Column({ name: 'range_end', type: 'date', nullable: true })
  rangeEnd!: string | null;

  @Column({ type: 'varchar', length: 512 })
  problem!: string;

  @Column({ name: 'reason_json', type: 'jsonb' })
  reasonJson!: string[];

  @Column({ name: 'suggestions_json', type: 'jsonb' })
  suggestionsJson!: string[];

  @Column({ type: 'varchar', length: 16 })
  priority!: string;

  @Column({ name: 'evidence_json', type: 'jsonb', nullable: true })
  evidenceJson!: Array<Record<string, unknown>> | null;

  @Column({ type: 'varchar', length: 32, default: 'succeeded' })
  status!: string;

  @Column({ name: 'reuse_of_report_id', type: 'bigint', nullable: true })
  reuseOfReportId!: string | null;

  @Column({ name: 'created_by', type: 'bigint', nullable: true })
  createdBy!: string | null;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
