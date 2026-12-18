import { Module } from '@nestjs/common';
import { ProjectService } from './project.service';
import { ProjectController } from './project.controller';
import { TaskService } from './task.service';
import { TaskController } from './task.controller';

@Module({
  controllers: [ProjectController, TaskController],
  providers: [ProjectService, TaskService],
})
export class ProjectModule {}
