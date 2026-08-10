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

  /** local | coze | dify；默认 local 保持既有行为 */
  @Column({ type: 'varchar', length: 32, default: 'local' })
  provider!: string;

  @Column({ name: 'provider_config', type: 'jsonb', default: () => "'{}'" })
  providerConfig!: Record<string, unknown>;

  @Column({ name: 'credential_ref', type: 'varchar', length: 128, nullable: true })
  credentialRef!: string | null;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;

  @Column({ name: 'updated_at', type: 'timestamptz', default: () => 'now()' })
  updatedAt!: Date;
}
