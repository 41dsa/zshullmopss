import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'audit_log' })
export class AuditLog {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'user_id', type: 'bigint', nullable: true })
  userId!: string | null;

  @Column({ type: 'varchar', length: 64 })
  action!: string;

  @Column({ type: 'varchar', length: 64 })
  module!: string;

  @Column({ name: 'trace_id', type: 'varchar', length: 64, nullable: true })
  traceId!: string | null;

  @Column({ name: 'input_summary', type: 'text', nullable: true })
  inputSummary!: string | null;

  @Column({ name: 'tool_result_summary', type: 'text', nullable: true })
  toolResultSummary!: string | null;

  @Column({ name: 'output_summary', type: 'text', nullable: true })
  outputSummary!: string | null;

  @Column({ type: 'boolean', default: true })
  success!: boolean;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
