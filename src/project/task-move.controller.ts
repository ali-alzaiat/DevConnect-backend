import {
  Body,
  Controller,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from 'src/auth/decorator/current-user.decorator';
import { UserEntity } from 'src/user/entities/user.entity';
import { MoveTaskDto } from './dto/move-task.dto';
import { Task } from './entities/task.entity';
import { TaskMoveService } from './task-move.service';

@ApiTags('Projects')
@Controller('project/:projectId/tasks')
export class TaskMoveController {
  constructor(private readonly taskMoveService: TaskMoveService) {}

  @Patch(':taskId/move')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Move a task to a column and position on the board',
    description:
      "Saves a kanban drag and drop. Returns all of the project's tasks in board order.",
  })
  @ApiResponse({ status: 200, type: [Task] })
  @ApiResponse({ status: 403, description: 'No edit access to the project' })
  @ApiResponse({ status: 404, description: 'Task not found in this project' })
  moveTask(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Param('taskId', ParseIntPipe) taskId: number,
    @Body() moveTaskDto: MoveTaskDto,
    @CurrentUser() user: UserEntity,
  ): Promise<Task[]> {
    return this.taskMoveService.moveTask(
      projectId,
      taskId,
      moveTaskDto,
      user.userId,
    );
  }
}
