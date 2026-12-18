import { ApiProperty } from '@nestjs/swagger';
import {
  IsDate,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
} from 'class-validator';

/** An article as a list or card shows it: no full `content`, only an excerpt. */
export default class ArticleListItemDto {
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

  @IsString()
  @ApiProperty({
    description: 'The start of the content as plain text, up to 200 characters',
  })
  excerpt: string;

  @IsNumber()
  @ApiProperty({ description: 'Estimated reading time in minutes' })
  readingMinutes: number;

  @IsObject()
  @ApiProperty()
  author: { name: string; id: number };

  @IsDate()
  @ApiProperty()
  createdAt: Date;

  @IsDate()
  @ApiProperty()
  updatedAt: Date;
}
