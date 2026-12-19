import { ApiProperty } from '@nestjs/swagger';
import { Visibility } from '@prisma/client';
import {
  IsArray,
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

  @IsArray()
  @ApiProperty({ type: String, isArray: true })
  tags: string[];

  @IsString()
  @IsOptional()
  @ApiProperty({
    required: false,
    example: '/v1/files/covers/0b9d3f0e-7c1a-4d8e-9a43-5f2b1c6d7e8f.webp',
    description:
      'Cover image address: a full URL when files are served from a public bucket, otherwise a path on this API',
  })
  coverImageUrl?: string;

  @IsNumber()
  @ApiProperty({
    example: 6,
    description:
      'Estimated minutes to read, calculated when the article is saved',
  })
  readingTimeMinutes: number;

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

  @IsIn(['ADMIN', 'OWNER', 'EDIT', 'SHARE', 'VIEW'])
  @ApiProperty({
    required: false,
    enum: ['ADMIN', 'OWNER', 'EDIT', 'SHARE', 'VIEW'],
  })
  permission?: string;
}
