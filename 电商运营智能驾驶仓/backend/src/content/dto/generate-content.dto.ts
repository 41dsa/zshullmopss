import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Min } from 'class-validator';

/** 内容生成入参；title / selling_point / video_script 已实现 */
export class GenerateContentDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  productId!: number;

  @IsIn(['title', 'selling_point', 'video_script', 'description'])
  contentType!: 'title' | 'selling_point' | 'video_script' | 'description';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  diagnosisReportId?: number;
}
