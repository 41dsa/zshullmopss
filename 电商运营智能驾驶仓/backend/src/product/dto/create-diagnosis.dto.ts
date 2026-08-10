import { Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsOptional } from 'class-validator';

export class CreateDiagnosisDto {
  @IsOptional()
  @IsDateString()
  rangeStart?: string;

  @IsOptional()
  @IsDateString()
  rangeEnd?: string;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  forceRefresh?: boolean = false;
}
