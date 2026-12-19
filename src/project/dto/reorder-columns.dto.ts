import { ApiProperty } from '@nestjs/swagger';
import { ArrayMinSize, IsArray, IsInt } from 'class-validator';

export class ReorderColumnsDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsInt({ each: true })
  @ApiProperty({
    type: [Number],
    description:
      'Every column id of the project, in the new order from left to right',
  })
  columnIds: number[];
}
