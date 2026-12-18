import { BadRequestException, NotFoundException } from '@nestjs/common';
import { UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from 'src/common/prisma/prisma.service';
import {
  ApiTokenService,
  hashApiToken,
  MAX_TOKENS_PER_USER,
} from './api-token.service';

describe('ApiTokenService', () => {
  let service: ApiTokenService;
  const prisma = {
    apiToken: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const module = await Test.createTestingModule({
      providers: [
        ApiTokenService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    service = module.get(ApiTokenService);
  });

  describe('create', () => {
    it('returns the token once and stores only its hash', async () => {
      prisma.apiToken.count.mockResolvedValue(0);
      prisma.apiToken.create.mockImplementation(({ data }) =>
        Promise.resolve({
          id: 7,
          createdAt: new Date(),
          lastUsedAt: null,
          ...data,
        }),
      );

      const created = await service.create(1, {
        name: ' CLI ',
        scopes: ['articles:read'],
        expiresInDays: 30,
      });

      expect(created.token).toMatch(/^dc_pat_[A-Za-z0-9_-]{43}$/);
      const [[{ data }]] = prisma.apiToken.create.mock.calls as [
        [{ data: { tokenHash: string; name: string } }],
      ];
      expect(data.tokenHash).toBe(hashApiToken(created.token));
      expect(JSON.stringify(data)).not.toContain(created.token);
      expect(data.name).toBe('CLI');
      expect(created.prefix).toBe(created.token.slice(0, 11));
      expect(created.expiresAt!.getTime()).toBeGreaterThan(
        Date.now() + 29 * 24 * 3600 * 1000,
      );
    });

    it('refuses more than the maximum number of tokens', async () => {
      prisma.apiToken.count.mockResolvedValue(MAX_TOKENS_PER_USER);
      await expect(
        service.create(1, { name: 'x', scopes: ['articles:read'] }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('authenticate', () => {
    const row = {
      id: 3,
      userId: 9,
      scopes: ['snippets:read', 'unknown:scope'],
      expiresAt: null,
      lastUsedAt: null,
      user: { email: 'a@b.c' },
    };

    it('resolves the owner and known scopes and records last use', async () => {
      prisma.apiToken.findUnique.mockResolvedValue(row);
      prisma.apiToken.update.mockResolvedValue(row);

      await expect(service.authenticate('dc_pat_abc')).resolves.toEqual({
        tokenId: 3,
        userId: 9,
        email: 'a@b.c',
        scopes: ['snippets:read'],
      });
      expect(prisma.apiToken.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tokenHash: hashApiToken('dc_pat_abc') },
        }),
      );
      expect(prisma.apiToken.update).toHaveBeenCalled();
    });

    it('skips the lastUsedAt write when it was written recently', async () => {
      prisma.apiToken.findUnique.mockResolvedValue({
        ...row,
        lastUsedAt: new Date(),
      });
      await service.authenticate('dc_pat_abc');
      expect(prisma.apiToken.update).not.toHaveBeenCalled();
    });

    it('rejects unknown and expired tokens', async () => {
      prisma.apiToken.findUnique.mockResolvedValue(null);
      await expect(service.authenticate('dc_pat_x')).rejects.toThrow(
        UnauthorizedException,
      );
      prisma.apiToken.findUnique.mockResolvedValue({
        ...row,
        expiresAt: new Date(Date.now() - 1000),
      });
      await expect(service.authenticate('dc_pat_x')).rejects.toThrow(
        'API token has expired',
      );
    });
  });

  it('only revokes the caller’s own tokens', async () => {
    prisma.apiToken.deleteMany.mockResolvedValue({ count: 0 });
    await expect(service.revoke(1, 5)).rejects.toThrow(NotFoundException);
    expect(prisma.apiToken.deleteMany).toHaveBeenCalledWith({
      where: { id: 5, userId: 1 },
    });
  });
});
