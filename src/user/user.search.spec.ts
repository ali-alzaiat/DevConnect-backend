import { Test } from '@nestjs/testing';
import { PrismaService } from 'src/common/prisma/prisma.service';
import {
  findManyArgs,
  mockFullTextSearch,
} from 'src/common/full-text/testing/full-text-search.mock';
import { UserService } from './user.service';

describe('UserService search', () => {
  const prisma = { user: { findMany: jest.fn(), count: jest.fn() } };
  let fullText = mockFullTextSearch();
  let service: UserService;

  beforeEach(async () => {
    jest.clearAllMocks();
    fullText = mockFullTextSearch();
    const module = await Test.createTestingModule({
      providers: [
        UserService,
        fullText.provider,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    service = module.get(UserService);
  });

  it('ranks by name and email start, best match first', async () => {
    fullText.mock.rankUsers.mockResolvedValue({ ids: [4, 2], total: 2 });
    prisma.user.findMany.mockResolvedValue([
      { id: 2, name: 'Alice B' },
      { id: 4, name: 'Alice' },
    ]);

    const result = await service.findAll(1, 10, 'alice');

    expect(fullText.mock.rankUsers).toHaveBeenCalledWith('alice', {
      page: 1,
      limit: 10,
      matchEmail: true,
    });
    expect(result.data.map((u) => u.id)).toEqual([4, 2]);
    expect(result.meta.total).toBe(2);
    expect(prisma.user.count).not.toHaveBeenCalled();
  });

  it('keeps the contains search for short queries', async () => {
    prisma.user.findMany.mockResolvedValue([]);
    prisma.user.count.mockResolvedValue(0);
    await service.findAll(1, 10, 'al');
    expect(findManyArgs(prisma.user.findMany).where).toEqual({
      OR: [{ name: { contains: 'al' } }, { email: { contains: 'al' } }],
    });
  });
});
