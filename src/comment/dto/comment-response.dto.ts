import { ApiProperty } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsDate,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
} from 'class-validator';

export class CommentAuthorDto {
  @IsNumber()
  @ApiProperty()
  id: number;

  @IsString()
  @ApiProperty()
  name: string;
}

/** A reply, or the shared fields of a top-level comment */
export class CommentReplyDto {
  @IsNumber()
  @ApiProperty()
  id: number;

  @IsString()
  @ApiProperty({
    description: 'Markdown. Empty when the comment was deleted',
  })
  body: string;

  @IsObject()
  @IsOptional()
  @ApiProperty({
    type: CommentAuthorDto,
    nullable: true,
    description: 'Null when the comment was deleted or the account is gone',
  })
  author: CommentAuthorDto | null;

  @IsNumber()
  @IsOptional()
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'The top-level comment this replies to, null on top level',
  })
  parentId: number | null;

  @IsDate()
  @ApiProperty()
  createdAt: Date;

  @IsDate()
  @IsOptional()
  @ApiProperty({ type: Date, nullable: true })
  editedAt: Date | null;

  @IsBoolean()
  @ApiProperty({
    description: 'Deleted but kept because it still has replies',
  })
  deleted: boolean;

  @IsBoolean()
  @ApiProperty({ description: 'The caller wrote it and may edit it' })
  canEdit: boolean;

  @IsBoolean()
  @ApiProperty({
    description:
      'The caller wrote it, owns the article or snippet, or is an admin',
  })
  canDelete: boolean;
}

export class CommentResponseDto extends CommentReplyDto {
  @IsNumber()
  @ApiProperty({ description: 'Replies still shown, deleted ones excluded' })
  replyCount: number;

  @IsArray()
  @ApiProperty({
    type: CommentReplyDto,
    isArray: true,
    description:
      'The oldest replies, up to 3 in lists; load the rest from /comments/{id}/replies',
  })
  replies: CommentReplyDto[];
}
