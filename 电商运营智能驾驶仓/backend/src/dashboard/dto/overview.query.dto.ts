import { IsIn, IsInt, IsOptional, Min } from 'class-validator';
import { Type, Transform } from 'class-transformer';

export type OverviewCompareType = 'wow' | 'dod';

export class OverviewQueryDto {
  @IsOptional()
  @IsIn(['wow', 'dod'])
  compareType?: OverviewCompareType;

  /**
   * 指定连接 id；省略或空表示全平台汇总。
   * 传字符串 "all" 也会被视为汇总。
   */
  @IsOptional()
  @Transform(({ value }) => {
    if (value == null || value === '' || value === 'all') return undefined;
    return Number(value);
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  connectionId?: number;
}
