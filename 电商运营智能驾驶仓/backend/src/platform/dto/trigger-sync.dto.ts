import { IsIn, IsString } from 'class-validator';

export class TriggerSyncDto {
  @IsString()
  @IsIn(['full', 'incremental'])
  jobType!: 'full' | 'incremental';
}
