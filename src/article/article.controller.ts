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
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ArticleService,
  MAX_COVER_BYTES,
  UploadedImage,
} from './article.service';
import { CoverUploadDto } from './dto/cover-upload.dto';
import { createArticleDto } from './dto/create-article.dto';
import ArticleResponseDto from './dto/article-response.dto';
import { ListScope } from 'src/common/visibility/visibility';
import {
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { updateArticleDto } from './dto/update-article.dto';
import { CurrentUser } from 'src/auth/decorator/current-user.decorator';
import { UserEntity } from 'src/user/entities/user.entity';
import { PaginatedResponseDto } from 'src/common/dto/pagination.dto';
import { ApiPaginatedResponse } from 'src/common/decorators/ApiPaginatedResponse';

@ApiTags('Articles')
@Controller('article')
export class ArticleController {
  constructor(private articleService: ArticleService) {}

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
  @ApiQuery({
    name: 'tag',
    required: false,
    type: String,
    description: 'Only articles with this tag',
  })
  @ApiPaginatedResponse(ArticleResponseDto)
  async getAllArticles(
    @Query('page') page: number = 1,
    @Query('limit') limit: number = 10,
    @CurrentUser() user: UserEntity,
    @Query('q') q?: string,
    @Query('scope', new ParseEnumPipe(ListScope, { optional: true }))
    scope?: ListScope,
    @Query('tag') tag?: string,
  ): Promise<PaginatedResponseDto<ArticleResponseDto>> {
    return await this.articleService.getAllArticles(
      page,
      limit,
      q,
      user.userId,
      scope,
      tag,
    );
  }

  @Get(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Get an article by ID' })
  @ApiResponse({ status: 200, type: ArticleResponseDto })
  @ApiResponse({ status: 404, description: 'Article not found' })
  getArticleById(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ): Promise<ArticleResponseDto> {
    return this.articleService.getArticleById(id, user.userId);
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

  @Put(':id/cover')
  @UseInterceptors(
    // Multer stops reading past the limit and answers 413 itself
    FileInterceptor('file', { limits: { fileSize: MAX_COVER_BYTES + 1 } }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: CoverUploadDto })
  @ApiOperation({
    summary: 'Upload a cover image (PNG, JPEG or WebP, up to 5 MB)',
    operationId: 'uploadArticleCover',
  })
  @ApiResponse({ status: 200, type: ArticleResponseDto })
  @ApiResponse({ status: 400, description: 'Not a PNG, JPEG or WebP image' })
  @ApiResponse({ status: 403, description: 'You cannot edit this article' })
  @ApiResponse({ status: 413, description: 'The image is larger than 5 MB' })
  uploadCover(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: UploadedImage | undefined,
    @CurrentUser() user: UserEntity,
  ): Promise<ArticleResponseDto> {
    return this.articleService.setCoverImage(id, file, user.userId);
  }

  @Delete(':id/cover')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Remove the cover image',
    operationId: 'removeArticleCover',
  })
  @ApiResponse({ status: 200, type: ArticleResponseDto })
  @ApiResponse({ status: 403, description: 'You cannot edit this article' })
  removeCover(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ): Promise<ArticleResponseDto> {
    return this.articleService.removeCoverImage(id, user.userId);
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
