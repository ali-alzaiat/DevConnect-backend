import { ApiProperty } from '@nestjs/swagger';
import { Visibility } from '@prisma/client';
import { IsArray, IsEnum, IsOptional, IsString } from 'class-validator';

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

  @IsString()
  @ApiProperty({ type: String, required: false })
  @IsOptional()
  description?: string | null;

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
