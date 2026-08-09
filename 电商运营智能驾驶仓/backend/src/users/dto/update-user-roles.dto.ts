import { ArrayNotEmpty, IsArray, IsIn } from 'class-validator';

export const ALL_ROLE_CODES = ['operator', 'ops_lead', 'boss', 'admin'] as const;
export type AssignableRoleCode = (typeof ALL_ROLE_CODES)[number];

export class UpdateUserRolesDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsIn(ALL_ROLE_CODES, { each: true })
  roleCodes!: AssignableRoleCode[];
}
