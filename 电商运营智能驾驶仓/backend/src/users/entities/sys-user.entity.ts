import { Column, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { SysUserRole } from './sys-user-role.entity';

@Entity({ name: 'sys_user' })
export class SysUser {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ type: 'varchar', length: 64 })
  username!: string;

  @Column({ name: 'password_hash', type: 'varchar', length: 255 })
  passwordHash!: string;

  @Column({ name: 'display_name', type: 'varchar', length: 64 })
  displayName!: string;

  /** 1=启用 0=停用 */
  @Column({ type: 'smallint', default: 1 })
  status!: number;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;

  @Column({ name: 'updated_at', type: 'timestamptz', default: () => 'now()' })
  updatedAt!: Date;

  @OneToMany(() => SysUserRole, (userRole) => userRole.user)
  userRoles!: SysUserRole[];
}
