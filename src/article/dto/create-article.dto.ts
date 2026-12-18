import { ApiProperty } from '@nestjs/swagger';
import { Visibility } from '@prisma/client';
import { IsEnum, IsOptional, IsString } from 'class-validator';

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
}
