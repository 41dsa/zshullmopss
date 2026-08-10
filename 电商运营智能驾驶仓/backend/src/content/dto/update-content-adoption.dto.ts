import { IsIn } from 'class-validator';

/** 采用/弃用标记 */
export class UpdateContentAdoptionDto {
  @IsIn(['adopted', 'rejected', 'pending'])
  status!: 'adopted' | 'rejected' | 'pending';
}
