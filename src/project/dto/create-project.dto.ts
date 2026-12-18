import { ApiProperty } from '@nestjs/swagger';
import { Visibility } from '@prisma/client';
import { IsArray, IsEnum, IsOptional, IsString } from 'class-validator';
import { Task } from '../entities/task.entity';

export class CreateProjectDto {
  @IsString()
  @ApiProperty()
  title: string;

  @IsString()
  @ApiProperty({ type: String, required: false })
  @IsOptional()
  description?: string;

  @IsArray()
  @ApiProperty({ type: [Task], required: false })
  @IsOptional()
  tasks?: Task[];

  @IsEnum(Visibility)
  @IsOptional()
  @ApiProperty({
    enum: Visibility,
    enumName: 'Visibility',
    required: false,
    default: Visibility.PRIVATE,
    description:
      'PUBLIC is listed for everyone signed in, UNLISTED opens by link only, PRIVATE is for the owner and people it is shared with',
  })
  visibility?: Visibility;
}
