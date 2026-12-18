import { Module } from '@nestjs/common';
import { ProjectService } from './project.service';
import { ProjectController } from './project.controller';
import { TaskMoveController } from './task-move.controller';
import { TaskMoveService } from './task-move.service';

@Module({
  controllers: [ProjectController, TaskMoveController],
  providers: [ProjectService, TaskMoveService],
})
export class ProjectModule {}
