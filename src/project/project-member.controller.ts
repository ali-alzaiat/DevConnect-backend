import { Controller, Get, HttpCode, Param, ParseIntPipe } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from 'src/auth/decorator/current-user.decorator';
import { UserEntity } from 'src/user/entities/user.entity';
import { ProjectMemberService } from './project-member.service';
import { ProjectMemberDto } from './dto/project-member.dto';

@ApiTags('Projects')
@Controller('project/:projectId/members')
export class ProjectMemberController {
  constructor(private readonly projectMemberService: ProjectMemberService) {}

  @Get()
  @HttpCode(200)
  @ApiOperation({
    summary: "List a project's members (owner and everyone it is shared with)",
  })
  @ApiResponse({ status: 200, type: [ProjectMemberDto] })
  @ApiResponse({ status: 404, description: 'Project not found' })
  getProjectMembers(
    @Param('projectId', ParseIntPipe) projectId: number,
    @CurrentUser() user: UserEntity,
  ): Promise<ProjectMemberDto[]> {
    return this.projectMemberService.getMembers(projectId, user.userId);
  }
}
