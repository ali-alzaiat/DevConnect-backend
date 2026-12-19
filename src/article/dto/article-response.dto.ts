import { ApiProperty } from '@nestjs/swagger';
import { ArticleSeriesNavDto } from './series-response.dto';
import {
  IsDate,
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

  @IsIn(['ADMIN', 'OWNER', 'EDIT', 'SHARE', 'VIEW'])
  @ApiProperty({
    required: false,
    enum: ['ADMIN', 'OWNER', 'EDIT', 'SHARE', 'VIEW'],
  })
  permission?: string;

  @ApiProperty({
    required: false,
    nullable: true,
    type: Number,
    description: 'Series the article belongs to, if any',
  })
  seriesId?: number | null;

  @ApiProperty({
    required: false,
    type: ArticleSeriesNavDto,
    description:
      'Series navigation. Only returned by GET /article/:id when the article is part of a series.',
  })
  series?: ArticleSeriesNavDto;
}
