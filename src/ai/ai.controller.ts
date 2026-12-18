import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import {
  ApiOperation,
  ApiResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { CurrentUser } from 'src/auth/decorator/current-user.decorator';
import { UserEntity } from 'src/user/entities/user.entity';
import { AiService } from './ai.service';
import { AiTextResponseDto } from './dto/ai-text-response.dto';
import {
  SuggestTasksDto,
  TaskSuggestionsResponseDto,
} from './dto/task-suggestions.dto';
import {
  SuggestTagsDto,
  TagSuggestionsResponseDto,
} from './dto/tag-suggestions.dto';
import { AiUsageDto } from './dto/ai-usage.dto';

@ApiTags('AI')
@ApiTooManyRequestsResponse({ description: 'Over the per-user AI limit' })
@ApiResponse({ status: 503, description: 'AI is not configured or failed' })
@Controller('ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Get('usage')
  @ApiOperation({ summary: 'Whether AI helpers are on, and today’s usage' })
  @ApiResponse({ status: 200, type: AiUsageDto })
  getAiUsage(@CurrentUser() user: UserEntity): Promise<AiUsageDto> {
    return this.aiService.usage(user.userId);
  }

  @Post('articles/:id/summary')
  @HttpCode(200)
  @ApiOperation({ summary: 'Summarize an article' })
  @ApiResponse({ status: 200, type: AiTextResponseDto })
  @ApiResponse({ status: 404, description: 'Article not found' })
  summarizeArticle(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ): Promise<AiTextResponseDto> {
    return this.aiService.summarizeArticle(id, user.userId);
  }

  @Post('snippets/:id/explanation')
  @HttpCode(200)
  @ApiOperation({ summary: 'Explain a code snippet' })
  @ApiResponse({ status: 200, type: AiTextResponseDto })
  @ApiResponse({ status: 404, description: 'Snippet not found' })
  explainSnippet(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ): Promise<AiTextResponseDto> {
    return this.aiService.explainSnippet(id, user.userId);
  }

  @Post('projects/:id/task-suggestions')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Suggest tasks for a project goal (nothing is saved)',
  })
  @ApiResponse({ status: 200, type: TaskSuggestionsResponseDto })
  @ApiResponse({ status: 404, description: 'Project not found' })
  suggestTasks(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: SuggestTasksDto,
    @CurrentUser() user: UserEntity,
  ): Promise<TaskSuggestionsResponseDto> {
    return this.aiService.suggestTasks(id, user.userId, body.goal);
  }

  @Post('tag-suggestions')
  @HttpCode(200)
  @ApiOperation({ summary: 'Suggest tags for an article or snippet draft' })
  @ApiResponse({ status: 200, type: TagSuggestionsResponseDto })
  suggestTags(
    @Body() body: SuggestTagsDto,
    @CurrentUser() user: UserEntity,
  ): Promise<TagSuggestionsResponseDto> {
    return this.aiService.suggestTags(body, user.userId);
  }
}
