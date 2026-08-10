import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { CONTENT_TEMPLATE_CODES, CONTENT_TONE_CODES } from '../content-options';

/** 内容生成入参；含 Phase 2 详情文案与语气/模板 */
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

  @IsOptional()
  @IsString()
  @IsIn([...CONTENT_TONE_CODES])
  toneCode?: string;

  @IsOptional()
  @IsString()
  @IsIn([...CONTENT_TEMPLATE_CODES])
  templateCode?: string;
}
