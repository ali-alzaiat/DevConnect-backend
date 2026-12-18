import { Controller, Get, HttpCode, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from 'src/auth/decorator/current-user.decorator';
import { UserEntity } from 'src/user/entities/user.entity';
import { SearchService } from './search.service';
import { SearchQueryDto } from './dto/search-query.dto';
import { SearchResponseDto } from './dto/search-response.dto';

@ApiTags('Search')
@Controller('search')
export class SearchController {
  constructor(private searchService: SearchService) {}

  @Get()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Search articles, snippets, projects and people at once',
    description:
      'Returns the best matches of each kind, ranked by relevance, limited to what the signed-in user can see. People results carry only id and name.',
  })
  @ApiResponse({ status: 200, type: SearchResponseDto })
  @ApiResponse({ status: 400, description: 'Missing or invalid query' })
  search(
    @Query() query: SearchQueryDto,
    @CurrentUser() user: UserEntity,
  ): Promise<SearchResponseDto> {
    return this.searchService.search(query.q, user.userId, query.limit);
  }
}
