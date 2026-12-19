import { ApiProperty } from '@nestjs/swagger';
import { Visibility } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsIn,
  IsDate,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import SnippetForkSourceDTO from './snippet-fork-source.dto';

export default class SnippetResponseDTO {
  @IsNumber()
  @ApiProperty()
  id: number;

  @IsString()
  @ApiProperty()
  name: string;

  @IsArray()
  @ApiProperty({ type: String, isArray: true })
  tags: string[];

  @IsString()
  @ApiProperty()
  code: string;

  @IsString()
  @ApiProperty({ type: String, required: false })
  @IsOptional()
  description?: string | null;

  @IsDate()
  @ApiProperty()
  createdAt: Date;

  @IsDate()
  @ApiProperty()
  updatedAt: Date;

  @IsEnum(Visibility)
  @ApiProperty({ enum: Visibility, enumName: 'Visibility' })
  visibility: Visibility;

  @IsNumber()
  @ApiProperty({ description: 'How many snippets were forked from this one' })
  forkCount: number;

  @ValidateNested()
  @Type(() => SnippetForkSourceDTO)
  @IsOptional()
  @ApiProperty({
    type: SnippetForkSourceDTO,
    required: false,
    nullable: true,
    description:
      'The snippet this one was forked from. Only sent on the detail endpoint, and only when the caller can still open the original',
  })
  forkedFrom?: SnippetForkSourceDTO | null;

  @IsIn(['ADMIN', 'OWNER', 'EDIT', 'SHARE', 'VIEW'])
  @ApiProperty({
    required: false,
    enum: ['ADMIN', 'OWNER', 'EDIT', 'SHARE', 'VIEW'],
  })
  permission?: string;
}
