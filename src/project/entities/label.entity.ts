import { ApiProperty } from '@nestjs/swagger';
import { LABEL_COLORS } from '../board.constants';

/** A label that can be put on a project's tasks */
export class Label {
  @ApiProperty()
  id: number;

  @ApiProperty({ maxLength: 40 })
  name: string;

  @ApiProperty({ enum: LABEL_COLORS, enumName: 'LabelColor' })
  color: string;
}
