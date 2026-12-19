import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateSeriesDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  @ApiProperty({ example: 'Building a NestJS API', maxLength: 120 })
  title: string;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  @ApiProperty({ required: false, maxLength: 500 })
  description?: string;
}
