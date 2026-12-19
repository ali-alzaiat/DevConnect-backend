import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseEnumPipe,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from 'src/auth/decorator/current-user.decorator';
import { UserEntity } from 'src/user/entities/user.entity';
import { PaginatedResponseDto } from 'src/common/dto/pagination.dto';
import { ApiPaginatedResponse } from 'src/common/decorators/ApiPaginatedResponse';
import { CommentService } from './comment.service';
import { CommentOrder, CommentTarget } from './comment-target';
import {
  CommentReplyDto,
  CommentResponseDto,
} from './dto/comment-response.dto';
import { CreateCommentDto, UpdateCommentDto } from './dto/create-comment.dto';

@ApiTags('Comments')
@Controller('comments')
export class CommentController {
  constructor(private commentService: CommentService) {}

  @Get()
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Top-level comments on an article or snippet, each with its first replies',
  })
  @ApiQuery({
    name: 'targetType',
    enum: CommentTarget,
    enumName: 'CommentTarget',
  })
  @ApiQuery({ name: 'targetId', type: Number })
  @ApiQuery({
    name: 'order',
    required: false,
    enum: CommentOrder,
    enumName: 'CommentOrder',
    description: 'newest (default) or oldest first',
  })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 20 })
  @ApiPaginatedResponse(CommentResponseDto)
  @ApiResponse({ status: 404, description: 'Item not found or not visible' })
  getComments(
    @Query('targetType', new ParseEnumPipe(CommentTarget))
    targetType: CommentTarget,
    @Query('targetId', ParseIntPipe) targetId: number,
    @CurrentUser() user: UserEntity,
    @Query('order', new ParseEnumPipe(CommentOrder, { optional: true }))
    order?: CommentOrder,
    @Query('page') page: number = 1,
    @Query('limit') limit: number = 20,
  ): Promise<PaginatedResponseDto<CommentResponseDto>> {
    return this.commentService.getComments(
      targetType,
      targetId,
      user.userId,
      order,
      Number(page),
      Number(limit),
    );
  }

  @Get(':id/replies')
  @HttpCode(200)
  @ApiOperation({ summary: 'Replies to a comment, oldest first' })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 20 })
  @ApiPaginatedResponse(CommentReplyDto)
  @ApiResponse({ status: 404, description: 'Comment not found' })
  getCommentReplies(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
    @Query('page') page: number = 1,
    @Query('limit') limit: number = 20,
  ): Promise<PaginatedResponseDto<CommentReplyDto>> {
    return this.commentService.getReplies(
      id,
      user.userId,
      Number(page),
      Number(limit),
    );
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Comment on an article or snippet, or reply' })
  @ApiResponse({ status: 201, type: CommentResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid body or parent comment' })
  @ApiResponse({ status: 404, description: 'Item not found or not visible' })
  createComment(
    @Body() body: CreateCommentDto,
    @CurrentUser() user: UserEntity,
  ): Promise<CommentResponseDto> {
    return this.commentService.createComment(body, user.userId);
  }

  @Patch(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Edit your own comment' })
  @ApiResponse({ status: 200, type: CommentResponseDto })
  @ApiResponse({ status: 403, description: 'Not the author' })
  @ApiResponse({ status: 404, description: 'Comment not found' })
  updateComment(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateCommentDto,
    @CurrentUser() user: UserEntity,
  ): Promise<CommentResponseDto> {
    return this.commentService.updateComment(id, body, user.userId);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    summary: "Delete a comment (its author, the item's owner or an admin)",
  })
  @ApiResponse({ status: 204, description: 'Comment deleted' })
  @ApiResponse({ status: 403, description: 'Not allowed to delete it' })
  @ApiResponse({ status: 404, description: 'Comment not found' })
  deleteComment(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ): Promise<void> {
    return this.commentService.deleteComment(id, user.userId);
  }
}
