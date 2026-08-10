import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

/** 内容列表筛选：类型 / 商品 / 分页 */
export class ListContentsQueryDto {
  @IsOptional()
  @IsIn(['title', 'selling_point', 'video_script', 'description'])
  contentType?: 'title' | 'selling_point' | 'video_script' | 'description';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  productId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number = 20;
}
