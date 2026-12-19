import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Patch,
  Query,
  ParseEnumPipe,
  ParseIntPipe,
} from '@nestjs/common';
import { ArticleService } from './article.service';
import { ReactionTarget } from '@prisma/client';
import { ReactionService } from 'src/reaction/reaction.service';
import { createArticleDto } from './dto/create-article.dto';
import ArticleResponseDto from './dto/article-response.dto';
import { ListScope } from 'src/common/visibility/visibility';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { updateArticleDto } from './dto/update-article.dto';
import { CurrentUser } from 'src/auth/decorator/current-user.decorator';
import { UserEntity } from 'src/user/entities/user.entity';
import { PaginatedResponseDto } from 'src/common/dto/pagination.dto';
import { ApiPaginatedResponse } from 'src/common/decorators/ApiPaginatedResponse';

@ApiTags('Articles')
@Controller('article')
export class ArticleController {
  constructor(
    private articleService: ArticleService,
    private reactionService: ReactionService,
  ) {}

  @Get()
  @HttpCode(200)
  @ApiOperation({ summary: 'Get all articles with pagination' })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 10 })
  @ApiQuery({
    name: 'q',
    required: false,
    type: String,
    description: 'Search articles by title or description',
  })
  @ApiQuery({
    name: 'scope',
    required: false,
    enum: ListScope,
    enumName: 'ListScope',
    description:
      'all (default): yours, shared with you and everyone public. mine: yours and shared with you only',
  })
  @ApiPaginatedResponse(ArticleResponseDto)
  async getAllArticles(
    @Query('page') page: number = 1,
    @Query('limit') limit: number = 10,
    @CurrentUser() user: UserEntity,
    @Query('q') q?: string,
    @Query('scope', new ParseEnumPipe(ListScope, { optional: true }))
    scope?: ListScope,
  ): Promise<PaginatedResponseDto<ArticleResponseDto>> {
    const result = await this.articleService.getAllArticles(
      page,
      limit,
      q,
      user.userId,
      scope,
    );
    // Counts are added after the (cached) list so reacting never has to
    // invalidate everyone's list cache
    return {
      ...result,
      data: await this.reactionService.attach(
        ReactionTarget.ARTICLE,
        result.data,
        user.userId,
      ),
    };
  }

  @Get(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Get an article by ID' })
  @ApiResponse({ status: 200, type: ArticleResponseDto })
  @ApiResponse({ status: 404, description: 'Article not found' })
  async getArticleById(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ): Promise<ArticleResponseDto> {
    const article = await this.articleService.getArticleById(id, user.userId);
    const [withArticleReactions] = await this.reactionService.attach(
      ReactionTarget.ARTICLE,
      [article],
      user.userId,
    );
    return withArticleReactions;
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Create a new article' })
  @ApiResponse({ status: 201, type: ArticleResponseDto })
  createArticle(
    @Body() body: createArticleDto,
    @CurrentUser() user: UserEntity,
  ): Promise<ArticleResponseDto> {
    return this.articleService.createArticle(body, user);
  }

  @Patch(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Update an article' })
  @ApiResponse({ status: 200, type: ArticleResponseDto })
  updateArticle(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateArticleDto: updateArticleDto,
    @CurrentUser() user: UserEntity,
  ) {
    return this.articleService.updateArticle(id, updateArticleDto, user.userId);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete an article' })
  @ApiResponse({ status: 204, description: 'Article deleted' })
  deleteArticle(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ) {
    return this.articleService.deleteArticle(id, user.userId);
  }
}
