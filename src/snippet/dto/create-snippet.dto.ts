import { ApiProperty } from '@nestjs/swagger';
import { IsArray, IsIn, IsOptional, IsString } from 'class-validator';
import { SNIPPET_LANGUAGES } from '../snippet-languages';

export default class CreateSnippetDTO {
  @IsString()
  @ApiProperty()
  name: string;

  @IsArray()
  @ApiProperty()
  tags: string[];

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
    description: 'Language used to color the code',
  })
  language?: string | null;

  @IsString()
  @ApiProperty({ type: String, required: false })
  @IsOptional()
  description?: string | null;
}
