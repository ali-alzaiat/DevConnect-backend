import { ApiProperty } from '@nestjs/swagger';
import { Priority, TaskStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsDate,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class CreateTaskDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'Task title is required' })
  @MaxLength(191, { message: 'Task title must be 191 characters or fewer' })
  @ApiProperty({ example: 'Write the release notes' })
  title: string;

  @IsString()
  @IsOptional()
  @ApiProperty({ type: String, required: false })
  description?: string;

  @Type(() => Date)
  @IsDate({ message: 'Due date must be a valid date' })
  @ApiProperty({ type: String, format: 'date-time' })
  dueDate: Date;

  @IsEnum(TaskStatus, {
    message: 'Status must be one of TO_DO, IN_PROGRESS or DONE',
  })
  @ApiProperty({ enum: TaskStatus, enumName: 'TaskStatus' })
  status: TaskStatus;

  @IsEnum(Priority, { message: 'Priority must be one of LOW, MEDIUM or HIGH' })
  @IsOptional()
  @ApiProperty({ enum: Priority, enumName: 'Priority', required: false })
  priority?: Priority;
}
