import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from 'src/auth/decorator/current-user.decorator';
import { UserEntity } from 'src/user/entities/user.entity';
import { BoardService } from './board.service';
import { BoardResponseDto } from './dto/board-response.dto';
import { CreateColumnDto } from './dto/create-column.dto';
import { UpdateColumnDto } from './dto/update-column.dto';
import { ReorderColumnsDto } from './dto/reorder-columns.dto';
import { DeleteColumnQueryDto } from './dto/delete-column-query.dto';

@ApiTags('Projects')
@ApiResponse({ status: 403, description: 'No edit access to the project' })
@Controller('project/:projectId/columns')
export class BoardColumnController {
  constructor(private readonly boardService: BoardService) {}

  @Post()
  @ApiOperation({ summary: 'Add a column to the end of the board' })
  @ApiResponse({ status: 201, type: BoardResponseDto })
  @ApiResponse({ status: 409, description: 'A column has that name' })
  createColumn(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateColumnDto,
    @CurrentUser() user: UserEntity,
  ): Promise<BoardResponseDto> {
    return this.boardService.createColumn(projectId, dto, user.userId);
  }

  // Declared before ':columnId' so "order" isn't read as a column id
  @Put('order')
  @ApiOperation({ summary: 'Reorder the board columns' })
  @ApiResponse({ status: 200, type: BoardResponseDto })
  @ApiResponse({ status: 400, description: 'Not every column was listed' })
  reorderColumns(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: ReorderColumnsDto,
    @CurrentUser() user: UserEntity,
  ): Promise<BoardResponseDto> {
    return this.boardService.reorderColumns(projectId, dto, user.userId);
  }

  @Patch(':columnId')
  @ApiOperation({
    summary: 'Rename a column or change the status its tasks count as',
  })
  @ApiResponse({ status: 200, type: BoardResponseDto })
  @ApiResponse({ status: 404, description: 'Column not found' })
  @ApiResponse({ status: 409, description: 'A column has that name' })
  updateColumn(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('columnId', ParseIntPipe) columnId: number,
    @Body() dto: UpdateColumnDto,
    @CurrentUser() user: UserEntity,
  ): Promise<BoardResponseDto> {
    return this.boardService.updateColumn(
      projectId,
      columnId,
      dto,
      user.userId,
    );
  }

  @Delete(':columnId')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Delete a column',
    description:
      'A column with tasks needs moveTasksTo; its tasks go to the end of that column. The last column cannot be deleted.',
  })
  @ApiResponse({ status: 200, type: BoardResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Last column, or tasks need a home',
  })
  @ApiResponse({ status: 404, description: 'Column not found' })
  deleteColumn(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('columnId', ParseIntPipe) columnId: number,
    @Query() query: DeleteColumnQueryDto,
    @CurrentUser() user: UserEntity,
  ): Promise<BoardResponseDto> {
    return this.boardService.deleteColumn(
      projectId,
      columnId,
      query.moveTasksTo,
      user.userId,
    );
  }
}
