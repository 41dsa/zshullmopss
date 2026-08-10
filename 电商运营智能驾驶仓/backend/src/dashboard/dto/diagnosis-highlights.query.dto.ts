import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';

/** 首页高优诊断默认条数 */
export const DEFAULT_DIAGNOSIS_HIGHLIGHT_LIMIT = 5;
/** 首页高优诊断最大条数 */
export const MAX_DIAGNOSIS_HIGHLIGHT_LIMIT = 20;

export class DiagnosisHighlightsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_DIAGNOSIS_HIGHLIGHT_LIMIT)
  limit?: number;

  /** true：强制经 Agent Worker 调 LLM 重新生成 */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  refresh?: boolean;
}
