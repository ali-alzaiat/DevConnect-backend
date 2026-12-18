import { Test, TestingModule } from '@nestjs/testing';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from 'src/common/prisma/prisma.service';
import {
  hashRefreshToken,
  RefreshTokenService,
  ROTATION_GRACE_MS,
} from './refresh-token.service';

describe('RefreshTokenService', () => {
  let service: RefreshTokenService;

  const mockPrisma = {
    refreshToken: {
      findUnique: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
    },
  };
  const config: Record<string, string | undefined> = {};
  const mockConfigService = { get: jest.fn((key: string) => config[key]) };

  const storedToken = (overrides: Record<string, unknown> = {}) => ({
    id: 5,
    userId: 9,
    familyId: 'family-1',
    tokenHash: hashRefreshToken('raw'),
    expiresAt: new Date(Date.now() + 60_000),
    rotatedAt: null,
    revokedAt: null,
    ...overrides,
  });

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RefreshTokenService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    service = module.get(RefreshTokenService);
    jest.clearAllMocks();
    delete config.REFRESH_TOKEN_TTL_DAYS;
  });

  describe('issue', () => {
    it('stores only a hash and starts a new family', async () => {
      const result = await service.issue(9);

      const [{ data }] = mockPrisma.refreshToken.create.mock.calls[0] as [
        {
          data: {
            userId: number;
            familyId: string;
            tokenHash: string;
            expiresAt: Date;
          };
        },
      ];
      expect(data.userId).toBe(9);
      expect(data.tokenHash).toBe(hashRefreshToken(result.token));
      expect(data.tokenHash).not.toBe(result.token);
      expect(data.familyId).toMatch(/^[0-9a-f-]{36}$/);
      expect(result.expiresAt).toEqual(data.expiresAt);
    });

    it('defaults to 30 days and honours REFRESH_TOKEN_TTL_DAYS', () => {
      const day = 24 * 60 * 60 * 1000;
      expect(service.ttlMs).toBe(30 * day);
      config.REFRESH_TOKEN_TTL_DAYS = '7';
      expect(service.ttlMs).toBe(7 * day);
      config.REFRESH_TOKEN_TTL_DAYS = 'nonsense';
      expect(service.ttlMs).toBe(30 * day);
    });

    it('cleans up the user expired tokens', async () => {
      await service.issue(9);
      expect(mockPrisma.refreshToken.deleteMany).toHaveBeenCalledWith({
        where: { userId: 9, expiresAt: { lt: expect.any(Date) as Date } },
      });
    });
  });

  describe('rotate', () => {
    it('rejects a missing token', async () => {
      await expect(service.rotate(undefined)).rejects.toThrow(
        UnauthorizedException,
      );
      expect(mockPrisma.refreshToken.findUnique).not.toHaveBeenCalled();
    });

    it.each([
      ['unknown', null],
      ['revoked', storedToken({ revokedAt: new Date() })],
      ['expired', storedToken({ expiresAt: new Date(Date.now() - 1) })],
    ])('rejects an %s token', async (_label, record) => {
      mockPrisma.refreshToken.findUnique.mockResolvedValue(record);

      await expect(service.rotate('raw')).rejects.toThrow(
        UnauthorizedException,
      );
      expect(mockPrisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('marks the token as rotated and issues the next one in the family', async () => {
      mockPrisma.refreshToken.findUnique.mockResolvedValue(storedToken());

      const result = await service.rotate('raw');

      expect(mockPrisma.refreshToken.findUnique).toHaveBeenCalledWith({
        where: { tokenHash: hashRefreshToken('raw') },
      });
      expect(mockPrisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { id: 5, rotatedAt: null },
        data: { rotatedAt: expect.any(Date) as Date },
      });
      expect(mockPrisma.refreshToken.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: 9,
          familyId: 'family-1',
        }) as object,
      });
      expect(result.userId).toBe(9);
      expect(result.token).not.toBe('raw');
    });

    it('accepts a just-rotated token during the grace period (parallel tabs)', async () => {
      mockPrisma.refreshToken.findUnique.mockResolvedValue(
        storedToken({ rotatedAt: new Date(Date.now() - 1000) }),
      );

      await expect(service.rotate('raw')).resolves.toMatchObject({
        userId: 9,
      });
      expect(mockPrisma.refreshToken.create).toHaveBeenCalled();
    });

    it('revokes the whole family when an old token is reused', async () => {
      mockPrisma.refreshToken.findUnique.mockResolvedValue(
        storedToken({
          rotatedAt: new Date(Date.now() - ROTATION_GRACE_MS - 1000),
        }),
      );

      await expect(service.rotate('raw')).rejects.toThrow(
        UnauthorizedException,
      );
      expect(mockPrisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { familyId: 'family-1', revokedAt: null },
        data: { revokedAt: expect.any(Date) as Date },
      });
      expect(mockPrisma.refreshToken.create).not.toHaveBeenCalled();
    });
  });

  describe('revoke', () => {
    it('revokes the family of a known token', async () => {
      mockPrisma.refreshToken.findUnique.mockResolvedValue({
        familyId: 'family-1',
      });

      await service.revoke('raw');

      expect(mockPrisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { familyId: 'family-1', revokedAt: null },
        data: { revokedAt: expect.any(Date) as Date },
      });
    });

    it('does nothing without a token or for an unknown one', async () => {
      await service.revoke(undefined);
      mockPrisma.refreshToken.findUnique.mockResolvedValue(null);
      await service.revoke('raw');

      expect(mockPrisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });
  });

  it('revokeAllForUser revokes every active token of the user', async () => {
    await service.revokeAllForUser(9);
    expect(mockPrisma.refreshToken.updateMany).toHaveBeenCalledWith({
      where: { userId: 9, revokedAt: null },
      data: { revokedAt: expect.any(Date) as Date },
    });
  });
});
