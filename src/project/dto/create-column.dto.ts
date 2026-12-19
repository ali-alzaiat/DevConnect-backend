import { ApiProperty } from '@nestjs/swagger';
import { TaskStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, Length } from 'class-validator';
import { TaskStatusEnum } from '../entities/task.entity';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateColumnDto {
  @Transform(trim)
  @IsString()
  @Length(1, 50)
  @ApiProperty({ minLength: 1, maxLength: 50, example: 'Review' })
  name: string;

  @IsOptional()
  @IsEnum(TaskStatus)
  @ApiProperty({
    enum: TaskStatusEnum,
    enumName: 'TaskStatusEnum',
    required: false,
    description: 'The status tasks in this column count as. Defaults to TO_DO.',
  })
  category?: TaskStatusEnum;
}
