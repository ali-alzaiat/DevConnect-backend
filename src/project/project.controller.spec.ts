import { Test, TestingModule } from '@nestjs/testing';
import { ProjectController } from './project.controller';
import { ProjectService } from './project.service';

describe('ProjectController', () => {
  let controller: ProjectController;
  const mockProjectService = {
    createProject: jest.fn(),
    getAllProjects: jest.fn(),
    getProjectById: jest.fn(),
    update: jest.fn(),
    deleteProject: jest.fn(),
    getProjectRepository: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ProjectController],
      providers: [{ provide: ProjectService, useValue: mockProjectService }],
    }).compile();

    controller = module.get<ProjectController>(ProjectController);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('returns the linked repository details for the current user', async () => {
    const summary = { status: 'ok', fullName: 'nestjs/nest' };
    mockProjectService.getProjectRepository.mockResolvedValue(summary);
    await expect(
      controller.getProjectRepository(4, { userId: 7 } as never),
    ).resolves.toBe(summary);
    expect(mockProjectService.getProjectRepository).toHaveBeenCalledWith(4, 7);
  });
});
