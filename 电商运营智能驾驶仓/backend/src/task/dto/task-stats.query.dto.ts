import { IsIn, IsOptional, IsString } from 'class-validator';

export class TaskStatsQueryDto {
  @IsOptional()
  @IsString()
  @IsIn(['self', 'team'])
  scope?: 'self' | 'team' = 'self';
}
