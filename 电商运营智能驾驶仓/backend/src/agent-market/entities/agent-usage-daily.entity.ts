import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'agent_usage_daily' })
export class AgentUsageDaily {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'agent_code', type: 'varchar', length: 64 })
  agentCode!: string;

  @Column({ name: 'usage_date', type: 'date' })
  usageDate!: string;

  @Column({ name: 'call_count', type: 'int', default: 0 })
  callCount!: number;

  @Column({ name: 'updated_at', type: 'timestamptz', default: () => 'now()' })
  updatedAt!: Date;
}
