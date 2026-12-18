import { Module } from '@nestjs/common';
import { ProjectService } from './project.service';
import { ProjectController } from './project.controller';
import { TaskService } from './task.service';
import { TaskController } from './task.controller';
import { ProjectMemberService } from './project-member.service';
import { ProjectMemberController } from './project-member.controller';

@Module({
  controllers: [ProjectController, TaskController, ProjectMemberController],
  providers: [ProjectService, TaskService, ProjectMemberService],
})
export class ProjectModule {}
