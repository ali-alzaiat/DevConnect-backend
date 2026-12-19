import { ApiProperty } from '@nestjs/swagger';
import {
  IsDate,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { SNIPPET_LANGUAGES } from '../snippet-languages';

export class SnippetRevisionAuthorDTO {
  @IsNumber()
  @ApiProperty()
  id: number;

  @IsString()
  @ApiProperty()
  name: string;
}

/** One saved version of a snippet: its content as it was after one save */
export default class SnippetRevisionDTO {
  @IsNumber()
  @ApiProperty()
  id: number;

  @IsNumber()
  @ApiProperty({ description: 'Version number within the snippet: 1, 2, 3...' })
  number: number;

  @IsString()
  @ApiProperty()
  name: string;

  @IsString()
  @IsOptional()
  @ApiProperty({ type: String, required: false, nullable: true })
  description?: string | null;

  @IsString()
  @ApiProperty()
  code: string;

  @IsIn(SNIPPET_LANGUAGES)
  @IsOptional()
  @ApiProperty({
    required: false,
    nullable: true,
    enum: SNIPPET_LANGUAGES,
    enumName: 'SnippetLanguage',
  })
  language?: string | null;

  @IsNumber()
  @IsOptional()
  @ApiProperty({
    type: Number,
    required: false,
    nullable: true,
    description: 'Set when this version restored an older version',
  })
  restoredFrom?: number | null;

  @ValidateNested()
  @Type(() => SnippetRevisionAuthorDTO)
  @IsOptional()
  @ApiProperty({
    type: SnippetRevisionAuthorDTO,
    required: false,
    nullable: true,
  })
  author?: SnippetRevisionAuthorDTO | null;

  @IsDate()
  @ApiProperty()
  createdAt: Date;
}
