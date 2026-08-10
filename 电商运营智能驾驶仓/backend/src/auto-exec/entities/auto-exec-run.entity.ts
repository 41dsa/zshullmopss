import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'auto_exec_run' })
export class AutoExecRun {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'varchar', length: 32 })
  mode!: string;

  @Column({ type: 'varchar', length: 32, default: 'pending' })
  status!: string;

  @Column({ name: 'write_kind', type: 'varchar', length: 32 })
  writeKind!: string;

  @Column({ name: 'product_id', type: 'bigint', nullable: true })
  productId!: string | null;

  @Column({ name: 'connection_id', type: 'bigint', nullable: true })
  connectionId!: string | null;

  @Column({ name: 'diagnosis_report_id', type: 'bigint', nullable: true })
  diagnosisReportId!: string | null;

  @Column({ name: 'task_id', type: 'bigint', nullable: true })
  taskId!: string | null;

  @Column({ name: 'write_request_id', type: 'bigint', nullable: true })
  writeRequestId!: string | null;

  @Column({ name: 'error_message', type: 'varchar', length: 512, nullable: true })
  errorMessage!: string | null;

  @Column({ name: 'input_json', type: 'jsonb', nullable: true })
  inputJson!: Record<string, unknown> | null;

  @Column({ name: 'result_json', type: 'jsonb', nullable: true })
  resultJson!: Record<string, unknown> | null;

  @Column({ name: 'created_by', type: 'bigint', nullable: true })
  createdBy!: string | null;

  @Column({ name: 'confirmed_by', type: 'bigint', nullable: true })
  confirmedBy!: string | null;

  @Column({ name: 'confirmed_at', type: 'timestamptz', nullable: true })
  confirmedAt!: Date | null;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;

  @Column({ name: 'updated_at', type: 'timestamptz', default: () => 'now()' })
  updatedAt!: Date;
}
