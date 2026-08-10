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

const WRITE_KINDS = ['product_title', 'product_price', 'ad_create_plan'] as const;

export class CreateAutoExecRunDto {
  @IsIn(WRITE_KINDS)
  writeKind!: (typeof WRITE_KINDS)[number];

  @ValidateIf(
    (body: CreateAutoExecRunDto) =>
      body.writeKind === 'product_title' || body.writeKind === 'product_price',
  )
  @Type(() => Number)
  @IsInt()
  @Min(1)
  productId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  diagnosisReportId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  connectionId?: number;

  /** 标题文本，或价格（元，两位小数） */
  @ValidateIf(
    (body: CreateAutoExecRunDto) =>
      body.writeKind === 'product_title' || body.writeKind === 'product_price',
  )
  @IsString()
  @MinLength(1)
  @MaxLength(512)
  proposedValue?: string;

  @ValidateIf((body: CreateAutoExecRunDto) => body.writeKind === 'ad_create_plan')
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  name?: string;

  @ValidateIf((body: CreateAutoExecRunDto) => body.writeKind === 'ad_create_plan')
  @Type(() => Number)
  @IsInt()
  @Min(0)
  dailyBudgetCent?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  targetRoas?: number;
}
