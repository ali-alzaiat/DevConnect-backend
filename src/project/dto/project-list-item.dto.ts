import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDate,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

/** How many of a project's tasks are in each column of its board. */
export class TaskCountsDto {
  @IsNumber()
  @ApiProperty()
  todo: number;

  @IsNumber()
  @ApiProperty()
  inProgress: number;

  @IsNumber()
  @ApiProperty()
  done: number;

  @IsNumber()
  @ApiProperty()
  total: number;
}

/** A project as a list or card shows it: task counts instead of every task. */
export class ProjectListItemDto {
  @IsNumber()
  @ApiProperty()
  id: number;

  @IsString()
  @ApiProperty()
  title: string;

  @IsString()
  @IsOptional()
  @ApiProperty({ required: false })
  description?: string;

  @ValidateNested()
  @Type(() => TaskCountsDto)
  @ApiProperty({ type: TaskCountsDto })
  taskCounts: TaskCountsDto;

  @IsObject()
  @ApiProperty({ required: false, nullable: true })
  owner: {
    id: number;
    name: string;
  } | null;

  @IsDate()
  @ApiProperty()
  createdAt: Date;

  @IsDate()
  @ApiProperty()
  updatedAt: Date;
}
