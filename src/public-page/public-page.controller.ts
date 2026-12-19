import { Controller, Get, Header, Param, ParseIntPipe } from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { PublicRoute } from 'src/auth/decorator/public-route.decorator';
import { PublicPageService } from './public-page.service';
import {
  PublicArticleDto,
  PublicProfileDto,
  PublicProjectDto,
  PublicSnippetDto,
  SitemapDto,
} from './dto/public-page.dto';

/** Short shared cache so crawlers and link previews don't hit the database on every request */
const PUBLIC_CACHE = 'public, max-age=300';

@ApiTags('Public pages')
@Controller('public')
export class PublicPageController {
  constructor(private readonly publicPageService: PublicPageService) {}

  @PublicRoute()
  @Get('articles/:id')
  @Header('Cache-Control', PUBLIC_CACHE)
  @ApiOperation({
    summary: 'A public article for signed-out readers and crawlers',
  })
  @ApiOkResponse({ type: PublicArticleDto })
  @ApiNotFoundResponse({ description: 'Missing, private or unlisted' })
  getPublicArticle(@Param('id', ParseIntPipe) id: number) {
    return this.publicPageService.getArticle(id);
  }

  @PublicRoute()
  @Get('snippets/:id')
  @Header('Cache-Control', PUBLIC_CACHE)
  @ApiOperation({
    summary: 'A public snippet for signed-out readers and crawlers',
  })
  @ApiOkResponse({ type: PublicSnippetDto })
  @ApiNotFoundResponse({ description: 'Missing, private or unlisted' })
  getPublicSnippet(@Param('id', ParseIntPipe) id: number) {
    return this.publicPageService.getSnippet(id);
  }

  @PublicRoute()
  @Get('projects/:id')
  @Header('Cache-Control', PUBLIC_CACHE)
  @ApiOperation({
    summary: 'A public project for signed-out readers and crawlers',
  })
  @ApiOkResponse({ type: PublicProjectDto })
  @ApiNotFoundResponse({ description: 'Missing, private or unlisted' })
  getPublicProject(@Param('id', ParseIntPipe) id: number) {
    return this.publicPageService.getProject(id);
  }

  @PublicRoute()
  @Get('users/:id')
  @Header('Cache-Control', PUBLIC_CACHE)
  @ApiOperation({
    summary:
      "A person's public profile: their public articles, snippets and projects",
  })
  @ApiOkResponse({ type: PublicProfileDto })
  @ApiNotFoundResponse({ description: 'Missing, or has nothing public' })
  getPublicProfile(@Param('id', ParseIntPipe) id: number) {
    return this.publicPageService.getProfile(id);
  }

  @PublicRoute()
  @Get('sitemap')
  @Header('Cache-Control', PUBLIC_CACHE)
  @ApiOperation({ summary: 'Every public page, for sitemap.xml' })
  @ApiOkResponse({ type: SitemapDto })
  getSitemap() {
    return this.publicPageService.getSitemap();
  }
}
