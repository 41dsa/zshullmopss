import { Column, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { SysUserRole } from './sys-user-role.entity';

@Entity({ name: 'sys_role' })
export class SysRole {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'role_code', type: 'varchar', length: 32 })
  roleCode!: string;

  @Column({ name: 'role_name', type: 'varchar', length: 64 })
  roleName!: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  description!: string | null;

  @Column({ name: 'created_at', type: 'timestamptz', default: () => 'now()' })
  createdAt!: Date;

  @OneToMany(() => SysUserRole, (userRole) => userRole.role)
  userRoles!: SysUserRole[];
}
