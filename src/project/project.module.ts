import { Module } from '@nestjs/common';
import { ProjectService } from './project.service';
import { ProjectController } from './project.controller';
import { GithubRepoService } from './github/github-repo.service';

@Module({
  controllers: [ProjectController],
  providers: [ProjectService, GithubRepoService],
})
export class ProjectModule {}
