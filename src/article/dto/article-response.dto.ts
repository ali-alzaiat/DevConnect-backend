import { ApiProperty } from '@nestjs/swagger';
import { ArticleStatus, Visibility } from '@prisma/client';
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

  @IsEnum(ArticleStatus)
  @ApiProperty({ enum: ArticleStatus, enumName: 'ArticleStatus' })
  status: ArticleStatus;

  @IsDate()
  @IsOptional()
  @ApiProperty({
    required: false,
    nullable: true,
    type: String,
    format: 'date-time',
    description: 'When a SCHEDULED article will go live',
  })
  publishAt?: Date | null;

  @IsDate()
  @IsOptional()
  @ApiProperty({
    required: false,
    nullable: true,
    type: String,
    format: 'date-time',
    description: 'When the article went live; null for drafts',
  })
  publishedAt?: Date | null;

  @IsIn(['ADMIN', 'OWNER', 'EDIT', 'SHARE', 'VIEW'])
  @ApiProperty({
    required: false,
    enum: ['ADMIN', 'OWNER', 'EDIT', 'SHARE', 'VIEW'],
  })
  permission?: string;
}
