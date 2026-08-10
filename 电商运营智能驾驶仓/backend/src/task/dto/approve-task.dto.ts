import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class ApproveTaskDto {
  @IsBoolean()
  approved!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  comment?: string;
}
