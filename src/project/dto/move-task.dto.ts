import { ApiProperty } from '@nestjs/swagger';
import { TaskStatus } from '@prisma/client';
import { IsEnum, IsInt, Min, ValidateIf } from 'class-validator';
import { TaskStatusEnum } from '../entities/task.entity';

export class MoveTaskDto {
  // Needed unless a status is given instead
  @ValidateIf(
    (dto: MoveTaskDto) =>
      dto.columnId !== undefined || dto.status === undefined,
  )
  @IsInt()
  @ApiProperty({
    required: false,
    description: 'Column the task is dropped in. Wins over status.',
  })
  columnId?: number;

  @ValidateIf((dto: MoveTaskDto) => dto.columnId === undefined)
  @IsEnum(TaskStatus)
  @ApiProperty({
    enum: TaskStatusEnum,
    enumName: 'TaskStatusEnum',
    required: false,
    description:
      'Without columnId: the task goes to the first column of this status',
  })
  status?: TaskStatusEnum;

  @IsInt()
  @Min(0)
  @ApiProperty({
    minimum: 0,
    description:
      'Position in that column after the move, starting at 0. Values past the end put the task last.',
  })
  index: number;
}
