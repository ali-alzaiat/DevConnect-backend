import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from 'src/auth/decorator/current-user.decorator';
import { UserEntity } from 'src/user/entities/user.entity';
import { SeriesService } from './series.service';
import { CreateSeriesDto } from './dto/create-series.dto';
import { UpdateSeriesDto } from './dto/update-series.dto';
import { ReorderSeriesDto } from './dto/reorder-series.dto';
import { SeriesResponseDto, SeriesSummaryDto } from './dto/series-response.dto';

@ApiTags('Series')
@Controller('series')
export class SeriesController {
  constructor(private seriesService: SeriesService) {}

  @Get('mine')
  @HttpCode(200)
  @ApiOperation({ summary: 'List the series you wrote' })
  @ApiResponse({ status: 200, type: [SeriesSummaryDto] })
  getMySeries(@CurrentUser() user: UserEntity): Promise<SeriesSummaryDto[]> {
    return this.seriesService.listMine(user.userId);
  }

  @Get(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Get a series with the parts you can read' })
  @ApiResponse({ status: 200, type: SeriesResponseDto })
  @ApiResponse({ status: 404, description: 'Series not found' })
  getSeriesById(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ): Promise<SeriesResponseDto> {
    return this.seriesService.getById(id, user.userId);
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Create a series' })
  @ApiResponse({ status: 201, type: SeriesResponseDto })
  createSeries(
    @Body() body: CreateSeriesDto,
    @CurrentUser() user: UserEntity,
  ): Promise<SeriesResponseDto> {
    return this.seriesService.create(body, user.userId);
  }

  @Patch(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Rename a series or change its description' })
  @ApiResponse({ status: 200, type: SeriesResponseDto })
  @ApiResponse({ status: 403, description: 'Not the author of the series' })
  updateSeries(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateSeriesDto,
    @CurrentUser() user: UserEntity,
  ): Promise<SeriesResponseDto> {
    return this.seriesService.update(id, body, user.userId);
  }

  @Put(':id/order')
  @HttpCode(200)
  @ApiOperation({ summary: 'Set the reading order of the parts in a series' })
  @ApiResponse({ status: 200, type: SeriesResponseDto })
  @ApiResponse({
    status: 400,
    description: 'articleIds does not list every part exactly once',
  })
  reorderSeries(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: ReorderSeriesDto,
    @CurrentUser() user: UserEntity,
  ): Promise<SeriesResponseDto> {
    return this.seriesService.reorder(id, body.articleIds, user.userId);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Delete a series (its articles are kept and leave the series)',
  })
  @ApiResponse({ status: 204, description: 'Series deleted' })
  deleteSeries(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ): Promise<void> {
    return this.seriesService.remove(id, user.userId);
  }
}
