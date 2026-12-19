import { ApiProperty } from '@nestjs/swagger';
import { ArrayUnique, IsArray, IsInt } from 'class-validator';

export class ReorderSeriesDto {
  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  @ApiProperty({
    type: [Number],
    description:
      'Every article id in the series, in the new reading order (part 1 first)',
    example: [12, 7, 15],
  })
  articleIds: number[];
}
