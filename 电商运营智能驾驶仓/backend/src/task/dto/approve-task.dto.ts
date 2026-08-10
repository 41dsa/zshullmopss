import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class ApproveTaskDto {
  @IsBoolean()
  approved!: boolean;

  /** 驳回时必填（服务端校验） */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  comment?: string;
}
