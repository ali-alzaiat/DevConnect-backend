import { ApiProperty } from '@nestjs/swagger';
import { Visibility } from '@prisma/client';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { MAX_TAGS_PER_ARTICLE, MAX_TAG_LENGTH } from 'src/common/tags/tags';

export class createArticleDto {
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

  @IsEnum(Visibility)
  @IsOptional()
  @ApiProperty({
    enum: Visibility,
    enumName: 'Visibility',
    required: false,
    default: Visibility.PRIVATE,
    description:
      'PUBLIC is listed for everyone signed in, UNLISTED opens by link only, PRIVATE is for the owner and people it is shared with',
  })
  visibility?: Visibility;

  @IsArray()
  @ArrayMaxSize(MAX_TAGS_PER_ARTICLE)
  @IsString({ each: true })
  @MaxLength(MAX_TAG_LENGTH + 1, { each: true })
  @IsOptional()
  @ApiProperty({
    type: String,
    isArray: true,
    required: false,
    description:
      'Topics, at most 4. Stored lower case without "#", spaces become dashes',
    example: ['react', 'testing'],
  })
  tags?: string[];
}
