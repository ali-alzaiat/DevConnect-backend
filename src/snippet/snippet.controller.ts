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
import { SnippetService } from './snippet.service';
import { ReactionTarget } from '@prisma/client';
import { ReactionService } from 'src/reaction/reaction.service';
import { ListScope } from 'src/common/visibility/visibility';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import SnippetResponseDTO from './dto/snippet-response.dto';
import CreateSnippetDTO from './dto/create-snippet.dto';
import { UpdateSnippetDto } from './dto/update-snippet.dto';
import { CurrentUser } from 'src/auth/decorator/current-user.decorator';
import { UserEntity } from 'src/user/entities/user.entity';
import { PaginatedResponseDto } from 'src/common/dto/pagination.dto';
import { ApiPaginatedResponse } from 'src/common/decorators/ApiPaginatedResponse';

@ApiTags('Snippets')
@Controller('snippet')
export class SnippetController {
  constructor(
    private snippetService: SnippetService,
    private reactionService: ReactionService,
  ) {}

  @Get()
  @HttpCode(200)
  @ApiOperation({ summary: 'Get all snippets with pagination' })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 10 })
  @ApiQuery({
    name: 'q',
    required: false,
    type: String,
    description: 'Search snippets by name, description, or tag',
  })
  @ApiQuery({
    name: 'scope',
    required: false,
    enum: ListScope,
    enumName: 'ListScope',
    description:
      'all (default): yours, shared with you and everyone public. mine: yours and shared with you only',
  })
  @ApiPaginatedResponse(SnippetResponseDTO)
  async getAllSnippets(
    @Query('page') page: number = 1,
    @Query('limit') limit: number = 10,
    @CurrentUser() user: UserEntity,
    @Query('q') q?: string,
    @Query('scope', new ParseEnumPipe(ListScope, { optional: true }))
    scope?: ListScope,
  ): Promise<PaginatedResponseDto<SnippetResponseDTO>> {
    const result = await this.snippetService.getAllSnippets(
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
        ReactionTarget.SNIPPET,
        result.data,
        user.userId,
      ),
    };
  }

  @Get(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Get a snippet by ID' })
  @ApiResponse({ status: 200, type: SnippetResponseDTO })
  @ApiResponse({ status: 404, description: 'Snippet not found' })
  async getSnippetById(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ): Promise<SnippetResponseDTO> {
    const snippet = await this.snippetService.getSnippetById(id, user.userId);
    const [withSnippetReactions] = await this.reactionService.attach(
      ReactionTarget.SNIPPET,
      [snippet],
      user.userId,
    );
    return withSnippetReactions;
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Create a new snippet' })
  @ApiResponse({ status: 201, type: SnippetResponseDTO })
  createSnippet(
    @Body() body: CreateSnippetDTO,
    @CurrentUser() user: UserEntity,
  ): Promise<SnippetResponseDTO> {
    return this.snippetService.createSnippet(body, user);
  }

  @Patch(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Update a snippet' })
  @ApiResponse({ status: 200, type: SnippetResponseDTO })
  updateSnippet(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateSnippetDto: UpdateSnippetDto,
    @CurrentUser() user: UserEntity,
  ): Promise<SnippetResponseDTO> {
    return this.snippetService.updateSnippet(id, updateSnippetDto, user.userId);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a snippet' })
  @ApiResponse({ status: 204, description: 'Snippet deleted' })
  deleteSnippet(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ) {
    return this.snippetService.deleteSnippet(id, user.userId);
  }
}
