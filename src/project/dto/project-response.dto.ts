import { ApiProperty } from '@nestjs/swagger';
import {
  IsArray,
  IsIn,
  IsDate,
  IsNumber,
  IsObject,
  IsString,
} from 'class-validator';
import { Task } from '../entities/task.entity';
import { BoardColumn } from '../entities/board-column.entity';
import { Label } from '../entities/label.entity';

export class ProjectResponseDto {
  @IsNumber()
  @ApiProperty()
  id: number;

  @IsString()
  @ApiProperty()
  title: string;

  @IsString()
  @ApiProperty({ required: false })
  description?: string;

  @IsArray()
  @ApiProperty({ type: [Task] })
  tasks: Task[];

  @ApiProperty({
    type: [BoardColumn],
    required: false,
    description: 'Board columns from left to right (single project only)',
  })
  columns?: BoardColumn[];

  @ApiProperty({
    type: [Label],
    required: false,
    description: 'Labels tasks can use (single project only)',
  })
  labels?: Label[];

  @IsObject()
  @ApiProperty({ required: false })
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

  @IsIn(['ADMIN', 'OWNER', 'EDIT', 'SHARE', 'VIEW'])
  @ApiProperty({
    required: false,
    enum: ['ADMIN', 'OWNER', 'EDIT', 'SHARE', 'VIEW'],
  })
  permission?: string;
}
