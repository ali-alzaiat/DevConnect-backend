import { ApiProperty } from '@nestjs/swagger';
import { ArticleStatus, Visibility } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsDate, IsEnum, IsOptional, IsString } from 'class-validator';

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

  @IsEnum(ArticleStatus)
  @IsOptional()
  @ApiProperty({
    enum: ArticleStatus,
    enumName: 'ArticleStatus',
    required: false,
    default: ArticleStatus.PUBLISHED,
    description:
      'DRAFT and SCHEDULED articles are seen by their author only. SCHEDULED needs publishAt',
  })
  status?: ArticleStatus;

  @Type(() => Date)
  @IsDate()
  @IsOptional()
  @ApiProperty({
    required: false,
    type: String,
    format: 'date-time',
    description:
      'When a SCHEDULED article goes live (ISO 8601, must be in the future)',
  })
  publishAt?: Date;
}
