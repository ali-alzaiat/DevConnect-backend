import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional } from 'class-validator';

export class DeleteColumnQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @ApiProperty({
    required: false,
    description:
      'Column that receives the deleted column’s tasks. Required when the column has tasks.',
  })
  moveTasksTo?: number;
}
