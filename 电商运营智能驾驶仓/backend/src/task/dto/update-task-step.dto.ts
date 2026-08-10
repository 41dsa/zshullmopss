import { IsBoolean } from 'class-validator';

export class UpdateTaskStepDto {
  @IsBoolean()
  isDone!: boolean;
}
