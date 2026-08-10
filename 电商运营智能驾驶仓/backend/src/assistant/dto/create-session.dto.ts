import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { ASSISTANT_SCENE_CODES } from '../scene-codes';

export class CreateSessionDto {
  @IsString()
  @IsIn([...ASSISTANT_SCENE_CODES])
  sceneCode!: (typeof ASSISTANT_SCENE_CODES)[number];

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  question?: string;
}
