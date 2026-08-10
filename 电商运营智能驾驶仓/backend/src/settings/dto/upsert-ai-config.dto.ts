import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class AiConfigItemDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  configKey!: string;

  @IsString()
  @MaxLength(8192)
  configValue!: string;
}

export class UpsertAiConfigDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => AiConfigItemDto)
  items!: AiConfigItemDto[];
}
