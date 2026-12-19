import { ApiProperty } from '@nestjs/swagger';
import { BoardColumn } from '../entities/board-column.entity';
import { Label } from '../entities/label.entity';
import { Task } from '../entities/task.entity';

/** A project's whole board, returned by every board change */
export class BoardResponseDto {
  @ApiProperty({ type: [BoardColumn] })
  columns: BoardColumn[];

  @ApiProperty({ type: [Label] })
  labels: Label[];

  @ApiProperty({ type: [Task], description: 'All tasks, in board order' })
  tasks: Task[];
}
