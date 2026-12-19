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
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from 'src/auth/decorator/current-user.decorator';
import { UserEntity } from 'src/user/entities/user.entity';
import { BoardService } from './board.service';
import { BoardResponseDto } from './dto/board-response.dto';
import { CreateLabelDto } from './dto/create-label.dto';
import { UpdateLabelDto } from './dto/update-label.dto';
import { SetTaskLabelsDto } from './dto/set-task-labels.dto';

@ApiTags('Projects')
@ApiResponse({ status: 403, description: 'No edit access to the project' })
@Controller('project/:projectId')
export class LabelController {
  constructor(private readonly boardService: BoardService) {}

  @Post('labels')
  @ApiOperation({ summary: 'Add a label to the project' })
  @ApiResponse({ status: 201, type: BoardResponseDto })
  @ApiResponse({ status: 409, description: 'A label has that name' })
  createLabel(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() dto: CreateLabelDto,
    @CurrentUser() user: UserEntity,
  ): Promise<BoardResponseDto> {
    return this.boardService.createLabel(projectId, dto, user.userId);
  }

  @Patch('labels/:labelId')
  @ApiOperation({ summary: 'Rename or recolor a label' })
  @ApiResponse({ status: 200, type: BoardResponseDto })
  @ApiResponse({ status: 404, description: 'Label not found' })
  @ApiResponse({ status: 409, description: 'A label has that name' })
  updateLabel(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('labelId', ParseIntPipe) labelId: number,
    @Body() dto: UpdateLabelDto,
    @CurrentUser() user: UserEntity,
  ): Promise<BoardResponseDto> {
    return this.boardService.updateLabel(projectId, labelId, dto, user.userId);
  }

  @Delete('labels/:labelId')
  @HttpCode(200)
  @ApiOperation({ summary: 'Delete a label and take it off every task' })
  @ApiResponse({ status: 200, type: BoardResponseDto })
  @ApiResponse({ status: 404, description: 'Label not found' })
  deleteLabel(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('labelId', ParseIntPipe) labelId: number,
    @CurrentUser() user: UserEntity,
  ): Promise<BoardResponseDto> {
    return this.boardService.deleteLabel(projectId, labelId, user.userId);
  }

  @Put('tasks/:taskId/labels')
  @ApiOperation({ summary: "Replace a task's labels" })
  @ApiResponse({ status: 200, type: BoardResponseDto })
  @ApiResponse({ status: 400, description: 'A label is not in this project' })
  @ApiResponse({ status: 404, description: 'Task not found' })
  setTaskLabels(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('taskId', ParseIntPipe) taskId: number,
    @Body() dto: SetTaskLabelsDto,
    @CurrentUser() user: UserEntity,
  ): Promise<BoardResponseDto> {
    return this.boardService.setTaskLabels(
      projectId,
      taskId,
      dto.labelIds,
      user.userId,
    );
  }
}
