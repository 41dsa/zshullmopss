import { IsDateString, IsOptional } from 'class-validator';

export class ProductDetailQueryDto {
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;
}
