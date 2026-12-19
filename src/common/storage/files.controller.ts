import {
  Controller,
  Get,
  NotFoundException,
  Param,
  Res,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { PublicRoute } from 'src/auth/decorator/public-route.decorator';
import { STORAGE_FOLDERS, StorageService } from './storage.service';

@ApiTags('Files')
@Controller('files')
export class FilesController {
  constructor(private readonly storage: StorageService) {}

  /**
   * Public so <img> tags can load files without a token. Names are random
   * and never reused, so browsers may cache them for good.
   */
  @Get(':folder/:name')
  @PublicRoute()
  @ApiProduces('image/png', 'image/jpeg', 'image/webp')
  @ApiParam({ name: 'folder', enum: STORAGE_FOLDERS })
  @ApiOperation({
    summary: 'An uploaded file, such as an article cover image',
    operationId: 'getFile',
  })
  @ApiResponse({ status: 200, description: 'The file' })
  @ApiResponse({ status: 404, description: 'No such file' })
  async getFile(
    @Param('folder') folder: string,
    @Param('name') name: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const file = await this.storage.get(`${folder}/${name}`);
    if (!file) throw new NotFoundException('File not found');
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(file.body, { length: file.size });
  }
}
