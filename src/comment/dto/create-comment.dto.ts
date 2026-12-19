import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { CommentTarget } from '../comment-target';

export const COMMENT_MAX_LENGTH = 10000;

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateCommentDto {
  @IsEnum(CommentTarget)
  @ApiProperty({ enum: CommentTarget, enumName: 'CommentTarget' })
  targetType: CommentTarget;

  @IsInt()
  @Min(1)
  @ApiProperty({ description: 'Id of the article or snippet' })
  targetId: number;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(COMMENT_MAX_LENGTH)
  @ApiProperty({ description: 'Markdown', maxLength: COMMENT_MAX_LENGTH })
  body: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @ApiProperty({
    required: false,
    description:
      'Comment to reply to. Replying to a reply joins the same thread, since replies go one level deep',
  })
  parentId?: number;
}

export class UpdateCommentDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(COMMENT_MAX_LENGTH)
  @ApiProperty({ description: 'Markdown', maxLength: COMMENT_MAX_LENGTH })
  body: string;
}
