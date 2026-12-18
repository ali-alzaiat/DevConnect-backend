import { ApiProperty } from '@nestjs/swagger';
import { Priority, TaskStatus, TaskType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsDate,
  IsEnum,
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

  @IsEnum(Priority)
  @IsOptional()
  @ApiProperty({ enum: Priority, enumName: 'Priority', required: false })
  priority?: Priority;

  @IsEnum(TaskType)
  @IsOptional()
  @ApiProperty({ enum: TaskType, enumName: 'TaskType', required: false })
  type?: TaskType;

  /** Read-only: who the task is assigned to, or null when nobody is */
  @IsOptional()
  @ApiProperty({
    type: TaskAssignee,
    nullable: true,
    required: false,
    readOnly: true,
  })
  assignee?: TaskAssignee | null;
}
