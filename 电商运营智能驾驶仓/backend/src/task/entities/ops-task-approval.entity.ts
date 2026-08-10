import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'ops_task_approval' })
export class OpsTaskApproval {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'task_id', type: 'bigint' })
  taskId!: string;

  @Column({ name: 'step_order', type: 'smallint' })
  stepOrder!: number;

  @Column({ name: 'approver_id', type: 'bigint', nullable: true })
  approverId!: string | null;

  @Column({ name: 'role_hint', type: 'varchar', length: 32, nullable: true })
  roleHint!: string | null;

  @Column({ type: 'varchar', length: 16, default: 'pending' })
  status!: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  comment!: string | null;

  @Column({ name: 'acted_by', type: 'bigint', nullable: true })
  actedBy!: string | null;

  @Column({ name: 'acted_at', type: 'timestamptz', nullable: true })
  actedAt!: Date | null;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
