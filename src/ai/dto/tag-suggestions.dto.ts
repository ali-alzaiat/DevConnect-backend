import { ApiProperty } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export const MAX_AI_INPUT_CHARS = 100_000;

export class SuggestTagsDto {
  @IsIn(['article', 'snippet'])
  @ApiProperty({ enum: ['article', 'snippet'] })
  kind: 'article' | 'snippet';

  @IsOptional()
  @IsString()
  @MaxLength(300)
  @ApiProperty({ required: false })
  title?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_AI_INPUT_CHARS)
  @ApiProperty({ description: 'Article text or snippet code' })
  content: string;
}

export class TagSuggestionsResponseDto {
  @IsArray()
  @IsString({ each: true })
  @ApiProperty({ type: [String] })
  tags: string[];

  @IsBoolean()
  @ApiProperty()
  cached: boolean;
}
