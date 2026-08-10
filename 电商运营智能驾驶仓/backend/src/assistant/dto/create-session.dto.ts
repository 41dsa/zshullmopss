import { IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

/** 内置场景或 ext_<agentCode> 外部直聊 */
const SCENE_CODE_PATTERN =
  /^(analyze_sales|analyze_product|daily_report|optimize_product|analyze_competitor|free_text|ext_[a-z][a-z0-9_]{1,62})$/;

export class CreateSessionDto {
  @IsString()
  @Matches(SCENE_CODE_PATTERN, {
    message:
      '非法 sceneCode；允许固定五场景 / free_text / ext_<agentCode>',
  })
  sceneCode!: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  question?: string;
}
