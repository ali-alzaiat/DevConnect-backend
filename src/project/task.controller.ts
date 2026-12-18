import {
  Body,
  Controller,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from 'src/auth/decorator/current-user.decorator';
import { UserEntity } from 'src/user/entities/user.entity';
import { TaskService } from './task.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { Task } from './entities/task.entity';

@ApiTags('Projects')
@Controller('project/:projectId/tasks')
export class TaskController {
  constructor(private readonly taskService: TaskService) {}

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Add a task to a project' })
  @ApiResponse({ status: 201, type: Task })
  @ApiResponse({ status: 400, description: 'Invalid task data' })
  @ApiResponse({ status: 403, description: 'No permission to edit project' })
  @ApiResponse({ status: 404, description: 'Project not found' })
  createTask(
    @Param('projectId', ParseIntPipe) projectId: number,
    @Body() createTaskDto: CreateTaskDto,
    @CurrentUser() user: UserEntity,
  ): Promise<Task> {
    return this.taskService.createTask(projectId, createTaskDto, user.userId);
  }
}
