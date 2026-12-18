import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { ProjectMemberService } from './project-member.service';
import { PrismaService } from 'src/common/prisma/prisma.service';

describe('ProjectMemberService', () => {
  let service: ProjectMemberService;
  const mockPrisma = {
    user: { findUnique: jest.fn() },
    project: { findFirst: jest.fn(), count: jest.fn() },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProjectMemberService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();
    service = module.get<ProjectMemberService>(ProjectMemberService);
  });

  it('lists the owner first, then everyone the project is shared with', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ role: 'USER' });
    mockPrisma.project.findFirst.mockResolvedValue({
      owner: { id: 1, name: 'Ali' },
      permissions: [
        { level: 'EDIT', user: { id: 2, name: 'Mona' } },
        { level: 'VIEW', user: { id: 3, name: 'Omar' } },
      ],
    });

    await expect(service.getMembers(7, 2)).resolves.toEqual([
      { id: 1, name: 'Ali', role: 'OWNER' },
      { id: 2, name: 'Mona', role: 'EDIT' },
      { id: 3, name: 'Omar', role: 'VIEW' },
    ]);
    expect(mockPrisma.project.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 7,
          OR: [{ ownerId: 2 }, { permissions: { some: { userId: 2 } } }],
        },
      }),
    );
  });

  it('lets admins see members of any project', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ role: 'ADMIN' });
    mockPrisma.project.findFirst.mockResolvedValue({
      owner: { id: 1, name: 'Ali' },
      permissions: [],
    });

    await service.getMembers(7, 9);

    expect(mockPrisma.project.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 7 } }),
    );
  });

  it('throws NotFoundException when the user cannot see the project', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ role: 'USER' });
    mockPrisma.project.findFirst.mockResolvedValue(null);

    await expect(service.getMembers(7, 2)).rejects.toThrow(NotFoundException);
  });

  it('checks membership by ownership or a share', async () => {
    mockPrisma.project.count.mockResolvedValue(1);
    await expect(service.isMember(7, 5)).resolves.toBe(true);
    mockPrisma.project.count.mockResolvedValue(0);
    await expect(service.isMember(7, 6)).resolves.toBe(false);
  });
});
