import { ApiProperty } from '@nestjs/swagger';
import { TaskStatusEnum } from './task.entity';

/** A column on a project's kanban board */
export class BoardColumn {
  @ApiProperty()
  id: number;

  @ApiProperty({ maxLength: 50 })
  name: string;

  @ApiProperty({
    enum: TaskStatusEnum,
    enumName: 'TaskStatusEnum',
    description:
      'The status tasks in this column count as, for progress and due dates',
  })
  category: TaskStatusEnum;

  @ApiProperty({ description: 'Position from left to right, starting at 0' })
  order: number;
}
