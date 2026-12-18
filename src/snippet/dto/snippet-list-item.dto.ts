import { ApiProperty } from '@nestjs/swagger';
import {
  IsArray,
  IsDate,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';

/** A snippet as a list or card shows it: no full `code`, only its first lines. */
export default class SnippetListItemDto {
  @IsNumber()
  @ApiProperty()
  id: number;

  @IsString()
  @ApiProperty()
  name: string;

  @IsString()
  @IsOptional()
  @ApiProperty({ type: String, required: false, nullable: true })
  description?: string | null;

  @IsArray()
  @ApiProperty({ type: String, isArray: true })
  tags: string[];

  @IsString()
  @ApiProperty({
    description:
      'The first 8 lines of the code, without a surrounding markdown fence',
  })
  codePreview: string;

  @IsString()
  @IsOptional()
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Language named on the markdown fence, if any',
  })
  language: string | null;

  @IsNumber()
  @ApiProperty({ description: 'Number of lines in the full code' })
  lineCount: number;

  @IsDate()
  @ApiProperty()
  createdAt: Date;

  @IsDate()
  @ApiProperty()
  updatedAt: Date;
}
