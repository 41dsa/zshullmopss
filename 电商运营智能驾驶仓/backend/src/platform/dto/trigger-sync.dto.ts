import { IsIn, IsInt, IsOptional, IsString, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class TriggerSyncDto {
  @IsString()
  @IsIn(['full', 'incremental'])
  jobType!: 'full' | 'incremental';

  /** 指定连接；多连接时必填（仅一条时可省略） */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  connectionId?: number;
}
