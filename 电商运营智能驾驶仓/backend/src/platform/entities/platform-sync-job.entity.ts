import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'platform_sync_job' })
export class PlatformSyncJob {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'connection_id', type: 'bigint' })
  connectionId!: string;

  @Column({ name: 'job_type', type: 'varchar', length: 32 })
  jobType!: string;

  @Column({ name: 'status', type: 'varchar', length: 32, default: 'pending' })
  status!: string;

  @Column({ name: 'started_at', type: 'timestamptz', nullable: true })
  startedAt!: Date | null;

  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true })
  finishedAt!: Date | null;

  @Column({ name: 'stats_json', type: 'jsonb', nullable: true })
  statsJson!: Record<string, unknown> | null;

  @Column({ name: 'error_message', type: 'varchar', length: 512, nullable: true })
  errorMessage!: string | null;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
