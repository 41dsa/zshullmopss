import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const ACTION_TYPES = ['title', 'main_image', 'detail', 'price'] as const;
const PRICING_STRATEGIES = [
  'manual',
  'align_competitor_min',
  'align_competitor_median',
] as const;

export class CreateProductWritePreviewDto {
  @IsIn(ACTION_TYPES)
  actionType!: (typeof ACTION_TYPES)[number];

  /** 直接提交拟写入值；与 contentItemId 二选一（可同时，优先 contentItem） */
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(20000)
  proposedValue?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  contentItemId?: number;

  /** 仅 actionType=price：人工 / 竞品最低 / 竞品中位 */
  @IsOptional()
  @IsIn(PRICING_STRATEGIES)
  pricingStrategy?: (typeof PRICING_STRATEGIES)[number];
}
