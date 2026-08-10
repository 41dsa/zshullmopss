import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'agent_catalog' })
export class AgentCatalog {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'agent_code', type: 'varchar', length: 64, unique: true })
  agentCode!: string;

  @Column({ type: 'varchar', length: 128 })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ name: 'tools_json', type: 'jsonb', default: () => "'[]'" })
  toolsJson!: string[];

  @Column({ name: 'keywords_json', type: 'jsonb', default: () => "'[]'" })
  keywordsJson!: string[];

  @Column({ type: 'boolean', default: true })
  enabled!: boolean;

  @Column({ name: 'quota_daily', type: 'int', default: 100 })
  quotaDaily!: number;

  @Column({ name: 'sort_order', type: 'int', default: 100 })
  sortOrder!: number;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;

  @Column({ name: 'updated_at', type: 'timestamptz', default: () => 'now()' })
  updatedAt!: Date;
}
