import {
  Controller,
  DefaultValuePipe,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseEnumPipe,
  ParseIntPipe,
  Put,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from 'src/auth/decorator/current-user.decorator';
import { UserEntity } from 'src/user/entities/user.entity';
import { PaginatedResponseDto } from 'src/common/dto/pagination.dto';
import { ApiPaginatedResponse } from 'src/common/decorators/ApiPaginatedResponse';
import { BookmarkService } from './bookmark.service';
import BookmarkResponseDto from './dto/bookmark-response.dto';
import BookmarkIdsDto from './dto/bookmark-ids.dto';
import { BookmarkType } from './bookmark-type';

const MAX_PAGE_SIZE = 50;

@ApiTags('Bookmarks')
@Controller('bookmarks')
export class BookmarkController {
  constructor(private bookmarkService: BookmarkService) {}

  @Get()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Reading list: saved articles and snippets, newest first',
  })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 20 })
  @ApiQuery({
    name: 'type',
    required: false,
    enum: BookmarkType,
    enumName: 'BookmarkType',
    description: 'Only articles or only snippets; both when left out',
  })
  @ApiPaginatedResponse(BookmarkResponseDto)
  listBookmarks(
    @CurrentUser() user: UserEntity,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
    @Query('type', new ParseEnumPipe(BookmarkType, { optional: true }))
    type?: BookmarkType,
  ): Promise<PaginatedResponseDto<BookmarkResponseDto>> {
    return this.bookmarkService.listBookmarks(
      user.userId,
      Math.max(1, page),
      Math.min(Math.max(1, limit), MAX_PAGE_SIZE),
      type,
    );
  }

  @Get('ids')
  @HttpCode(200)
  @ApiOperation({
    summary: 'IDs of everything the caller has saved',
  })
  @ApiResponse({ status: 200, type: BookmarkIdsDto })
  getBookmarkIds(@CurrentUser() user: UserEntity): Promise<BookmarkIdsDto> {
    return this.bookmarkService.getBookmarkIds(user.userId);
  }

  @Put('articles/:id')
  @HttpCode(204)
  @ApiResponse({ status: 204, description: 'Saved (or already saved)' })
  @ApiResponse({ status: 404, description: 'Article not found' })
  bookmarkArticle(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ): Promise<void> {
    return this.bookmarkService.bookmarkArticle(id, user.userId);
  }

  @Delete('articles/:id')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Remove an article from the reading list',
  })
  @ApiResponse({ status: 204, description: 'Removed (or was not saved)' })
  removeArticleBookmark(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ): Promise<void> {
    return this.bookmarkService.removeArticleBookmark(id, user.userId);
  }

  @Put('snippets/:id')
  @HttpCode(204)
  @ApiResponse({ status: 204, description: 'Saved (or already saved)' })
  @ApiResponse({ status: 404, description: 'Snippet not found' })
  bookmarkSnippet(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ): Promise<void> {
    return this.bookmarkService.bookmarkSnippet(id, user.userId);
  }

  @Delete('snippets/:id')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Remove a snippet from the reading list',
  })
  @ApiResponse({ status: 204, description: 'Removed (or was not saved)' })
  removeSnippetBookmark(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ): Promise<void> {
    return this.bookmarkService.removeSnippetBookmark(id, user.userId);
  }
}
