import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsInt } from 'class-validator';
import { MAX_LABELS_PER_PROJECT } from '../board.constants';

export class SetTaskLabelsDto {
  @IsArray()
  @ArrayMaxSize(MAX_LABELS_PER_PROJECT)
  @IsInt({ each: true })
  @ApiProperty({
    type: [Number],
    description: 'All labels the task should have. An empty list removes them.',
  })
  labelIds: number[];
}
