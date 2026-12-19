import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsString, Length } from 'class-validator';
import { LABEL_COLORS } from '../board.constants';

export class CreateLabelDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, 40)
  @ApiProperty({ minLength: 1, maxLength: 40, example: 'frontend' })
  name: string;

  @IsIn(LABEL_COLORS)
  @ApiProperty({ enum: LABEL_COLORS, enumName: 'LabelColor' })
  color: string;
}
