import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

const ACTION_TYPES = ['create_plan', 'adjust_budget'] as const;

export class CreateAdWritePreviewDto {
  @IsIn(ACTION_TYPES)
  actionType!: (typeof ACTION_TYPES)[number];

  @Type(() => Number)
  @IsInt()
  @Min(1)
  connectionId!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  productId?: number;

  @ValidateIf((body: CreateAdWritePreviewDto) => body.actionType === 'adjust_budget')
  @Type(() => Number)
  @IsInt()
  @Min(1)
  campaignId?: number;

  @ValidateIf((body: CreateAdWritePreviewDto) => body.actionType === 'create_plan')
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  name?: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  dailyBudgetCent!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  targetRoas?: number;
}
