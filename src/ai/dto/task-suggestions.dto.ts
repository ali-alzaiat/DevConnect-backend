import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export enum SuggestedTaskPriority {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
}

export class SuggestTasksDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  @ApiProperty({
    required: false,
    description:
      'What the user wants to achieve next. Defaults to the project description.',
  })
  goal?: string;
}

export class SuggestedTaskDto {
  @IsString()
  @ApiProperty()
  title: string;

  @IsString()
  @ApiProperty()
  description: string;

  @IsEnum(SuggestedTaskPriority)
  @ApiProperty({
    enum: SuggestedTaskPriority,
    enumName: 'SuggestedTaskPriority',
  })
  priority: SuggestedTaskPriority;
}

export class TaskSuggestionsResponseDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SuggestedTaskDto)
  @ApiProperty({ type: [SuggestedTaskDto] })
  tasks: SuggestedTaskDto[];

  @IsBoolean()
  @ApiProperty()
  cached: boolean;
}
