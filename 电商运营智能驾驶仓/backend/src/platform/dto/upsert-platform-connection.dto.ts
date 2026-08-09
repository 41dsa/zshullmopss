import { IsBoolean, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export const MVP_PLATFORM_CODES = ['douyin', 'pinduoduo', 'xiaohongshu'] as const;

export class UpsertPlatformConnectionDto {
  @IsString()
  @IsIn(MVP_PLATFORM_CODES)
  platformCode!: (typeof MVP_PLATFORM_CODES)[number];

  @IsOptional()
  @IsString()
  @MaxLength(128)
  storeName?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(4096)
  authCredential!: string;

  @IsBoolean()
  syncEnabled!: boolean;
}
