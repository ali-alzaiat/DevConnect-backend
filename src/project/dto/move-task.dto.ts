import { ApiProperty } from '@nestjs/swagger';
import { TaskStatus } from '@prisma/client';
import { IsEnum, IsInt, Min } from 'class-validator';
import { TaskStatusEnum } from '../entities/task.entity';

export class MoveTaskDto {
  @IsEnum(TaskStatus)
  @ApiProperty({
    enum: TaskStatusEnum,
    enumName: 'TaskStatusEnum',
    description: 'Column the task is dropped in',
  })
  status: TaskStatusEnum;

  @IsInt()
  @Min(0)
  @ApiProperty({
    minimum: 0,
    description:
      'Position in that column after the move, starting at 0. Values past the end put the task last.',
  })
  index: number;
}
