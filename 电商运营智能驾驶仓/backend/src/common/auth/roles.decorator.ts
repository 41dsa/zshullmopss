import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'roles';
export type RoleCode = 'operator' | 'ops_lead' | 'boss' | 'admin';

export const Roles = (...roles: RoleCode[]) => SetMetadata(ROLES_KEY, roles);
