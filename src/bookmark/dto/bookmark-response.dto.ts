import { ApiProperty } from '@nestjs/swagger';
import { Visibility } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDate,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { BookmarkType } from '../bookmark-type';

export class BookmarkAuthorDto {
  @IsNumber()
  @ApiProperty()
  id: number;

  @IsString()
  @ApiProperty()
  name: string;
}

/** The article fields a reading list row needs (no body) */
export class BookmarkedArticleDto {
  @IsNumber()
  @ApiProperty()
  id: number;

  @IsString()
  @ApiProperty()
  title: string;

  @IsString()
  @IsOptional()
  @ApiProperty({ type: String, required: false })
  description?: string;

  @ValidateNested()
  @Type(() => BookmarkAuthorDto)
  @ApiProperty({ type: BookmarkAuthorDto })
  author: BookmarkAuthorDto;

  @IsEnum(Visibility)
  @ApiProperty({ enum: Visibility, enumName: 'Visibility' })
  visibility: Visibility;

  @IsDate()
  @ApiProperty()
  createdAt: Date;
}

/** The snippet fields a reading list row needs (no code) */
export class BookmarkedSnippetDto {
  @IsNumber()
  @ApiProperty()
  id: number;

  @IsString()
  @ApiProperty()
  name: string;

  @IsString()
  @IsOptional()
  @ApiProperty({ type: String, required: false })
  description?: string;

  @IsArray()
  @ApiProperty({ type: String, isArray: true })
  tags: string[];

  @ValidateNested()
  @Type(() => BookmarkAuthorDto)
  @ApiProperty({ type: BookmarkAuthorDto })
  author: BookmarkAuthorDto;

  @IsEnum(Visibility)
  @ApiProperty({ enum: Visibility, enumName: 'Visibility' })
  visibility: Visibility;

  @IsDate()
  @ApiProperty()
  createdAt: Date;
}

export default class BookmarkResponseDto {
  @IsNumber()
  @ApiProperty()
  id: number;

  @IsEnum(BookmarkType)
  @ApiProperty({ enum: BookmarkType, enumName: 'BookmarkType' })
  type: BookmarkType;

  @IsDate()
  @ApiProperty({ description: 'When it was saved' })
  createdAt: Date;

  @ValidateNested()
  @IsOptional()
  @Type(() => BookmarkedArticleDto)
  @ApiProperty({ type: BookmarkedArticleDto, required: false })
  article?: BookmarkedArticleDto;

  @ValidateNested()
  @IsOptional()
  @Type(() => BookmarkedSnippetDto)
  @ApiProperty({ type: BookmarkedSnippetDto, required: false })
  snippet?: BookmarkedSnippetDto;
}
