import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'metric_definition' })
export class MetricDefinition {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'metric_code', type: 'varchar', length: 64 })
  metricCode!: string;

  @Column({ name: 'metric_name', type: 'varchar', length: 64 })
  metricName!: string;

  @Column({ name: 'definition_text', type: 'text' })
  definitionText!: string;

  @Column({ name: 'unit', type: 'varchar', length: 32, nullable: true })
  unit!: string | null;

  @Column({ name: 'updated_at', type: 'timestamptz', default: () => 'now()' })
  updatedAt!: Date;
}
