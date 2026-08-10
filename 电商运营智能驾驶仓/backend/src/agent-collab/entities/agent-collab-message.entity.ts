import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'agent_collab_message' })
export class AgentCollabMessage {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'run_id', type: 'bigint' })
  runId!: string;

  @Column({ name: 'round_no', type: 'int', default: 0 })
  roundNo!: number;

  @Column({ name: 'agent_code', type: 'varchar', length: 64 })
  agentCode!: string;

  @Column({ type: 'varchar', length: 32, default: 'agent' })
  role!: string;

  @Column({ type: 'text' })
  content!: string;

  @Column({ name: 'payload_json', type: 'jsonb', nullable: true })
  payloadJson!: Record<string, unknown> | null;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
