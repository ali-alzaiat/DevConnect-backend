import { Test, TestingModule } from '@nestjs/testing';
import { UserService } from './user.service';
import { PrismaService } from 'src/common/prisma/prisma.service';

describe('UserService', () => {
  let service: UserService;
  const mockPrisma = {
    user: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    userPreference: {
      upsert: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UserService,
        {
          provide: PrismaService,
          useValue: mockPrisma,
        },
      ],
    }).compile();

    service = module.get<UserService>(UserService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('gives new accounts the system theme', async () => {
      mockPrisma.user.create.mockResolvedValue({ id: 1, password: 'hash' });

      await service.create({
        email: 'a@b.co',
        password: 'Secret1!',
        name: 'A',
      });

      const [[args]] = mockPrisma.user.create.mock.calls as [
        [{ data: { preferences: unknown } }],
      ];
      expect(args.data.preferences).toEqual({
        create: { theme: 'system', language: 'en' },
      });
    });
  });

  describe('updatePreferences', () => {
    it('upserts the row so users without preferences get one', async () => {
      mockPrisma.userPreference.upsert.mockResolvedValue({
        theme: 'dark',
        language: 'en',
      });

      const result = await service.updatePreferences(7, { theme: 'dark' });

      expect(mockPrisma.userPreference.upsert).toHaveBeenCalledWith({
        where: { userId: 7 },
        update: { theme: 'dark' },
        create: { userId: 7, theme: 'dark' },
        select: { theme: true, language: true },
      });
      expect(result).toEqual({ theme: 'dark', language: 'en' });
    });
  });
});
