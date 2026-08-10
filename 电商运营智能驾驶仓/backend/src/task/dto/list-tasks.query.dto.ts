import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export const TASK_STATUS_VALUES = [
  'todo',
  'in_progress',
  'pending_review',
  'done',
] as const;

export const TASK_SOURCE_VALUES = ['ai_auto', 'manual', 'ai_suggestion'] as const;

export class ListTasksQueryDto {
  @IsOptional()
  @IsString()
  @IsIn([...TASK_STATUS_VALUES])
  status?: (typeof TASK_STATUS_VALUES)[number];

  @IsOptional()
  @IsString()
  @IsIn([...TASK_SOURCE_VALUES])
  source?: (typeof TASK_SOURCE_VALUES)[number];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  assigneeId?: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize: number = 50;
}
