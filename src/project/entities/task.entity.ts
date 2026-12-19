import { ApiProperty } from '@nestjs/swagger';
import { Priority, TaskStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsDate,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';

export enum TaskStatusEnum {
  TO_DO = 'TO_DO',
  IN_PROGRESS = 'IN_PROGRESS',
  DONE = 'DONE',
}

/** The project member a task is assigned to */
export class TaskAssignee {
  @ApiProperty()
  id: number;

  @ApiProperty()
  name: string;
}

export class Task {
  @IsNumber()
  @ApiProperty()
  @IsOptional()
  id?: number;

  @IsString()
  @ApiProperty()
  title: string;

  @IsString()
  @IsOptional()
  @ApiProperty()
  description?: string;

  @Type(() => Date)
  @IsDate()
  @ApiProperty()
  dueDate: Date;

  @ApiProperty()
  @IsEnum(TaskStatus)
  status: TaskStatusEnum;

  @IsInt()
  @IsOptional()
  @ApiProperty({
    required: false,
    description: 'Position within its board column, starting at 0',
  })
  order?: number;

  @IsInt()
  @IsOptional()
  @ApiProperty({
    required: false,
    description: 'Board column the task is in',
  })
  columnId?: number;

  @IsOptional()
  @IsInt({ each: true })
  @ApiProperty({
    type: [Number],
    required: false,
    description: 'Ids of the project labels on this task',
  })
  labelIds?: number[];

  @IsEnum(Priority)
  @IsOptional()
  @ApiProperty({ enum: Priority, enumName: 'Priority', required: false })
  priority?: Priority;

  /** Who the task is assigned to, or null when nobody is */
  @IsOptional()
  @ApiProperty({ type: TaskAssignee, nullable: true, required: false })
  assignee?: TaskAssignee | null;
}
