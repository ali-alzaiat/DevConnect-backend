import { Module } from '@nestjs/common';
import { ProjectService } from './project.service';
import { ProjectController } from './project.controller';
import { TaskMoveController } from './task-move.controller';
import { TaskMoveService } from './task-move.service';
import { BoardColumnController } from './board-column.controller';
import { LabelController } from './label.controller';
import { BoardService } from './board.service';

@Module({
  controllers: [
    ProjectController,
    TaskMoveController,
    BoardColumnController,
    LabelController,
  ],
  providers: [ProjectService, TaskMoveService, BoardService],
})
export class ProjectModule {}
