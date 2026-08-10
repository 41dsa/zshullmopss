import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

/** 一键优化包：生成方案并创建可执行任务步骤 */
export class CreateOptimizationPackageDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  assigneeId?: number;

  @IsOptional()
  @IsDateString()
  dueAt?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(256)
  title?: string;

  /** 非高优诊断默认拒绝；显式 true 可继续 */
  @IsOptional()
  @IsBoolean()
  allowNonHigh?: boolean;
}
