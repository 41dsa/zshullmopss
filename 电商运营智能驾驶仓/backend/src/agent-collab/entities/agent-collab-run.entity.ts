import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'agent_collab_run' })
export class AgentCollabRun {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'varchar', length: 32, default: 'pending' })
  status!: string;

  @Column({ type: 'text' })
  question!: string;

  @Column({ name: 'product_id', type: 'bigint', nullable: true })
  productId!: string | null;

  @Column({ name: 'session_id', type: 'bigint', nullable: true })
  sessionId!: string | null;

  @Column({ name: 'plan_json', type: 'jsonb', nullable: true })
  planJson!: Record<string, unknown> | null;

  @Column({ name: 'result_json', type: 'jsonb', nullable: true })
  resultJson!: Record<string, unknown> | null;

  @Column({ name: 'consensus_json', type: 'jsonb', nullable: true })
  consensusJson!: Record<string, unknown> | null;

  @Column({ name: 'error_message', type: 'varchar', length: 512, nullable: true })
  errorMessage!: string | null;

  @Column({ name: 'created_by', type: 'bigint', nullable: true })
  createdBy!: string | null;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;

  @Column({ name: 'updated_at', type: 'timestamptz', default: () => 'now()' })
  updatedAt!: Date;
}
