import {
  Controller,
  Delete,
  HttpCode,
  Param,
  ParseEnumPipe,
  ParseIntPipe,
  Put,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ReactionTarget, ReactionType } from '@prisma/client';
import { CurrentUser } from 'src/auth/decorator/current-user.decorator';
import { UserEntity } from 'src/user/entities/user.entity';
import { ReactionService } from './reaction.service';
import { ReactionSummaryDto } from './dto/reaction-summary.dto';

const typeParam = ApiParam({
  name: 'type',
  enum: ReactionType,
  enumName: 'ReactionType',
});
const typePipe = new ParseEnumPipe(ReactionType);

/**
 * PUT adds a reaction and DELETE removes it. Both are idempotent and return
 * the item's new counts, so the client can settle its optimistic update.
 */
@ApiTags('Reactions')
@Controller()
export class ReactionController {
  constructor(private reactionService: ReactionService) {}

  @Put('article/:id/reactions/:type')
  @HttpCode(200)
  @typeParam
  @ApiOperation({ summary: 'Add a reaction to an article' })
  @ApiResponse({ status: 200, type: ReactionSummaryDto })
  @ApiResponse({ status: 404, description: 'Article not found' })
  addArticleReaction(
    @Param('id', ParseIntPipe) id: number,
    @Param('type', typePipe) type: ReactionType,
    @CurrentUser() user: UserEntity,
  ): Promise<ReactionSummaryDto> {
    return this.reactionService.addReaction(
      ReactionTarget.ARTICLE,
      id,
      type,
      user.userId,
    );
  }

  @Delete('article/:id/reactions/:type')
  @HttpCode(200)
  @typeParam
  @ApiOperation({ summary: 'Remove your reaction from an article' })
  @ApiResponse({ status: 200, type: ReactionSummaryDto })
  @ApiResponse({ status: 404, description: 'Article not found' })
  removeArticleReaction(
    @Param('id', ParseIntPipe) id: number,
    @Param('type', typePipe) type: ReactionType,
    @CurrentUser() user: UserEntity,
  ): Promise<ReactionSummaryDto> {
    return this.reactionService.removeReaction(
      ReactionTarget.ARTICLE,
      id,
      type,
      user.userId,
    );
  }

  @Put('snippet/:id/reactions/:type')
  @HttpCode(200)
  @typeParam
  @ApiOperation({ summary: 'Add a reaction to a snippet' })
  @ApiResponse({ status: 200, type: ReactionSummaryDto })
  @ApiResponse({ status: 404, description: 'Snippet not found' })
  addSnippetReaction(
    @Param('id', ParseIntPipe) id: number,
    @Param('type', typePipe) type: ReactionType,
    @CurrentUser() user: UserEntity,
  ): Promise<ReactionSummaryDto> {
    return this.reactionService.addReaction(
      ReactionTarget.SNIPPET,
      id,
      type,
      user.userId,
    );
  }

  @Delete('snippet/:id/reactions/:type')
  @HttpCode(200)
  @typeParam
  @ApiOperation({ summary: 'Remove your reaction from a snippet' })
  @ApiResponse({ status: 200, type: ReactionSummaryDto })
  @ApiResponse({ status: 404, description: 'Snippet not found' })
  removeSnippetReaction(
    @Param('id', ParseIntPipe) id: number,
    @Param('type', typePipe) type: ReactionType,
    @CurrentUser() user: UserEntity,
  ): Promise<ReactionSummaryDto> {
    return this.reactionService.removeReaction(
      ReactionTarget.SNIPPET,
      id,
      type,
      user.userId,
    );
  }
}
