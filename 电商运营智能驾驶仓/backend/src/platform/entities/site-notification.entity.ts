import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'site_notification' })
export class SiteNotification {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'user_id', type: 'bigint' })
  userId!: string;

  @Column({ name: 'title', type: 'varchar', length: 128 })
  title!: string;

  @Column({ name: 'content', type: 'varchar', length: 512 })
  content!: string;

  @Column({ name: 'notify_type', type: 'varchar', length: 32 })
  notifyType!: string;

  @Column({ name: 'ref_type', type: 'varchar', length: 32, nullable: true })
  refType!: string | null;

  @Column({ name: 'ref_id', type: 'bigint', nullable: true })
  refId!: string | null;

  @Column({ name: 'is_read', type: 'boolean', default: false })
  isRead!: boolean;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;
}
