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

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(4096)
  /** 新建必填；更新时可省略（沿用已加密凭证） */
  authCredential?: string;

  @IsBoolean()
  syncEnabled!: boolean;
}
