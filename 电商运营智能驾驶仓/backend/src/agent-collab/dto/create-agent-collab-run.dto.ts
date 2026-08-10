import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class CreateAgentCollabRunDto {
  @IsString()
  @MaxLength(2000)
  question!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  productId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  sessionId?: number;
}
