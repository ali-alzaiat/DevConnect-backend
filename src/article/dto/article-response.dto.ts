import { ApiProperty } from '@nestjs/swagger';
import { Visibility } from '@prisma/client';
import {
  IsDate,
  IsEnum,
  IsNumber,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
} from 'class-validator';

export default class ArticleResponseDto {
  @IsNumber()
  @ApiProperty()
  id: number;

  @IsString()
  @ApiProperty()
  title: string;

  @IsString()
  @IsOptional()
  @ApiProperty()
  description?: string;

  @IsString()
  @ApiProperty()
  content: string;

  @IsObject()
  @ApiProperty()
  author: { name: string; id: number };

  @IsDate()
  @ApiProperty()
  createdAt: Date;

  @IsDate()
  @ApiProperty()
  updatedAt: Date;

  @IsEnum(Visibility)
  @ApiProperty({ enum: Visibility, enumName: 'Visibility' })
  visibility: Visibility;

  @IsNumber()
  @ApiProperty({ description: 'Comments shown on the item' })
  commentCount: number;

  @IsIn(['ADMIN', 'OWNER', 'EDIT', 'SHARE', 'VIEW'])
  @ApiProperty({
    required: false,
    enum: ['ADMIN', 'OWNER', 'EDIT', 'SHARE', 'VIEW'],
  })
  permission?: string;
}
