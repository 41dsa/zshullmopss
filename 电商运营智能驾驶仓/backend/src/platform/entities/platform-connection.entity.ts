import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'platform_connection' })
export class PlatformConnection {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'platform_code', type: 'varchar', length: 32 })
  platformCode!: string;

  @Column({ name: 'store_name', type: 'varchar', length: 128, nullable: true })
  storeName!: string | null;

  @Column({ name: 'store_external_id', type: 'varchar', length: 64, nullable: true })
  storeExternalId!: string | null;

  @Column({ name: 'auth_credential_enc', type: 'text' })
  authCredentialEnc!: string;

  @Column({ name: 'sync_enabled', type: 'boolean', default: true })
  syncEnabled!: boolean;

  @Column({ name: 'connection_status', type: 'varchar', length: 32, default: 'disconnected' })
  connectionStatus!: string;

  @Column({ name: 'last_sync_at', type: 'timestamptz', nullable: true })
  lastSyncAt!: Date | null;

  @Column({ name: 'last_sync_status', type: 'varchar', length: 32, nullable: true })
  lastSyncStatus!: string | null;

  @Column({ name: 'last_error_message', type: 'varchar', length: 512, nullable: true })
  lastErrorMessage!: string | null;

  @Column({ name: 'created_by', type: 'bigint' })
  createdBy!: string;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;

  @Column({ name: 'updated_at', type: 'timestamptz', default: () => 'now()' })
  updatedAt!: Date;
}
