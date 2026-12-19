import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  HttpCode,
  Patch,
  ParseIntPipe,
  Query,
} from '@nestjs/common';
import { ProjectService } from './project.service';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { ProjectResponseDto } from './dto/project-response.dto';
import { ProjectRepositoryDto } from './dto/project-repository.dto';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from 'src/auth/decorator/current-user.decorator';
import { UserEntity } from 'src/user/entities/user.entity';
import { PaginatedResponseDto } from 'src/common/dto/pagination.dto';
import { ProjectListingFilter } from 'src/types/project-list-filters';
import { ApiPaginatedResponse } from 'src/common/decorators/ApiPaginatedResponse';

@ApiTags('Projects')
@Controller('project')
export class ProjectController {
  constructor(private readonly projectService: ProjectService) {}

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Create a new project' })
  @ApiResponse({ status: 201, type: ProjectResponseDto })
  createProject(
    @Body() createProjectDto: CreateProjectDto,
    @CurrentUser() user: UserEntity,
  ): Promise<ProjectResponseDto> {
    return this.projectService.createProject(createProjectDto, user);
  }

  @Get()
  @HttpCode(200)
  @ApiOperation({ summary: 'Get all projects with pagination' })
  @ApiQuery({ name: 'page', required: false, type: Number, example: 1 })
  @ApiQuery({ name: 'limit', required: false, type: Number, example: 10 })
  @ApiQuery({
    name: 'sortBy',
    required: false,
    type: String,
    description: 'Field to sort by',
    example: 'updatedAt',
  })
  @ApiQuery({
    name: 'sortOrder',
    required: false,
    type: String,
    enum: ['asc', 'desc'],
    example: 'desc',
  })
  @ApiQuery({
    name: 'searchTerm',
    required: false,
    type: String,
    description: 'Search projects by title or description',
  })
  @ApiQuery({
    name: 'updatedAtFrom',
    required: false,
    type: String,
    format: 'date-time',
    description: 'Filter projects updated after this date',
  })
  @ApiQuery({
    name: 'updatedAtTo',
    required: false,
    type: String,
    format: 'date-time',
    description: 'Filter projects updated before this date',
  })
  @ApiPaginatedResponse(ProjectResponseDto)
  async getAllProjects(
    @Query() filters: ProjectListingFilter,
    @CurrentUser() user: UserEntity,
  ): Promise<PaginatedResponseDto<ProjectResponseDto>> {
    return await this.projectService.getAllProjects(filters, user.userId);
  }

  @Get(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Get a project by ID' })
  @ApiResponse({ status: 200, type: ProjectResponseDto })
  @ApiResponse({ status: 404, description: 'Project not found' })
  getProjectById(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ): Promise<ProjectResponseDto> {
    return this.projectService.getProjectById(id, user.userId);
  }

  @Get(':id/repository')
  @HttpCode(200)
  @ApiOperation({
    summary: "Get GitHub details of the project's linked repository",
    description:
      'Stars, forks, language and the latest commit, read from GitHub and cached for 10 minutes. Check status: not_found means GitHub has no public repo at that address, unavailable means GitHub could not be reached.',
  })
  @ApiResponse({ status: 200, type: ProjectRepositoryDto })
  @ApiResponse({
    status: 404,
    description: 'Project not found, or no repository is linked',
  })
  getProjectRepository(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ): Promise<ProjectRepositoryDto> {
    return this.projectService.getProjectRepository(id, user.userId);
  }

  @Patch(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Update a project' })
  @ApiResponse({ status: 200, type: ProjectResponseDto })
  updateProject(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateProjectDto: UpdateProjectDto,
    @CurrentUser() user: UserEntity,
  ) {
    return this.projectService.update(id, updateProjectDto, user.userId);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a project' })
  @ApiResponse({ status: 204, description: 'Project deleted' })
  deleteProject(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: UserEntity,
  ) {
    return this.projectService.deleteProject(id, user.userId);
  }
}
