import { IsIn, IsOptional } from 'class-validator';

export type OverviewCompareType = 'wow' | 'dod';

export class OverviewQueryDto {
  @IsOptional()
  @IsIn(['wow', 'dod'])
  compareType?: OverviewCompareType;
}
