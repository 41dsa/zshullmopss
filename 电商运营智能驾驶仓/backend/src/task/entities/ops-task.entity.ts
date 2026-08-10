import { Column, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { OpsTaskStep } from './ops-task-step.entity';

@Entity({ name: 'ops_task' })
export class OpsTask {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'varchar', length: 256 })
  title!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ type: 'varchar', length: 32 })
  source!: string;

  @Column({ type: 'varchar', length: 16, default: 'medium' })
  priority!: string;

  @Column({ type: 'varchar', length: 32, default: 'todo' })
  status!: string;

  @Column({ name: 'assignee_id', type: 'bigint', nullable: true })
  assigneeId!: string | null;

  @Column({ name: 'creator_id', type: 'bigint', nullable: true })
  creatorId!: string | null;

  @Column({ name: 'due_at', type: 'timestamptz', nullable: true })
  dueAt!: Date | null;

  @Column({ name: 'progress_percent', type: 'smallint', default: 0 })
  progressPercent!: number;

  @Column({ name: 'product_id', type: 'bigint', nullable: true })
  productId!: string | null;

  @Column({ name: 'diagnosis_report_id', type: 'bigint', nullable: true })
  diagnosisReportId!: string | null;

  @Column({ name: 'ai_session_id', type: 'bigint', nullable: true })
  aiSessionId!: string | null;

  @Column({ name: 'optimization_plan_id', type: 'bigint', nullable: true })
  optimizationPlanId!: string | null;

  @Column({ name: 'remind_sent', type: 'boolean', default: false })
  remindSent!: boolean;

  @Column({ name: 'approver_id', type: 'bigint', nullable: true })
  approverId!: string | null;

  @Column({ name: 'review_entered_at', type: 'timestamptz', nullable: true })
  reviewEnteredAt!: Date | null;

  @Column({ name: 'reject_reason', type: 'varchar', length: 500, nullable: true })
  rejectReason!: string | null;

  @Column({ name: 'approval_step', type: 'smallint', default: 0 })
  approvalStep!: number;

  @Column({ name: 'approval_escalated', type: 'boolean', default: false })
  approvalEscalated!: boolean;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;

  @Column({ name: 'updated_at', type: 'timestamptz', default: () => 'now()' })
  updatedAt!: Date;

  @OneToMany(() => OpsTaskStep, (step) => step.task)
  steps!: OpsTaskStep[];
}
