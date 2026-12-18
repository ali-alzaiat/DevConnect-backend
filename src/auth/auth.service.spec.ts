import { Test, TestingModule } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { GithubSignInException } from './github/github-oauth.client';
import { RefreshTokenService } from './refresh-token.service';
import { JwtService } from '@nestjs/jwt';
import { UserService } from 'src/user/user.service';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { createHash } from 'crypto';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { MailService } from 'src/common/mail/mail.service';
import {
  FORGOT_PASSWORD_MESSAGE,
  RESET_PASSWORD_MESSAGE,
} from './auth.service';

jest.mock('bcrypt');

describe('AuthService', () => {
  let service: AuthService;

  const mockUserService = {
    create: jest.fn(),
    findByEmailWithPassword: jest.fn(),
  };

  const mockJwtService = {
    sign: jest.fn(),
  };

  const mockPrisma = {
    user: { findUnique: jest.fn(), update: jest.fn(), create: jest.fn() },
    passwordResetToken: {
      findUnique: jest.fn(),
      create: jest.fn(),
      deleteMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const mockMailService = { sendPasswordResetEmail: jest.fn() };

  const refreshExpiry = new Date('2027-01-01T00:00:00Z');
  const mockRefreshTokenService = {
    issue: jest.fn(),
    rotate: jest.fn(),
    revoke: jest.fn(),
    revokeAllForUser: jest.fn(),
  };

  const mockConfigService = {
    get: jest.fn((key: string) =>
      key === 'FRONTEND_URL' ? 'http://app.test/' : undefined,
    ),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: UserService, useValue: mockUserService },
        { provide: JwtService, useValue: mockJwtService },
        { provide: PrismaService, useValue: mockPrisma },
        { provide: MailService, useValue: mockMailService },
        { provide: ConfigService, useValue: mockConfigService },
        { provide: RefreshTokenService, useValue: mockRefreshTokenService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    jest.clearAllMocks();
  });

  describe('signup', () => {
    it('should create a user successfully', async () => {
      const dto = {
        email: 'test@test.com',
        password: 'Password123!',
        name: 'Test User',
      };
      const mockUser = { id: 1, ...dto };
      mockUserService.create.mockResolvedValue(mockUser);

      const result = await service.signup(dto);
      expect(result).toEqual(mockUser);
      expect(mockUserService.create).toHaveBeenCalledWith(dto);
    });
  });

  describe('login', () => {
    const loginDto = { email: 'test@test.com', password: 'Password123!' };
    const mockUser = {
      id: 1,
      email: 'test@test.com',
      password: 'hashedPassword',
      name: 'Test User',
    };

    it('should login successfully with correct credentials', async () => {
      mockUserService.findByEmailWithPassword.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(true);
      mockJwtService.sign.mockReturnValue('mock-jwt-token');
      mockRefreshTokenService.issue.mockResolvedValue({
        token: 'refresh-1',
        expiresAt: refreshExpiry,
      });

      const result = await service.login(loginDto);

      expect(result).toEqual({
        response: {
          token: 'mock-jwt-token',
          user: { id: 1, email: 'test@test.com', name: 'Test User' },
        },
        refreshToken: { token: 'refresh-1', expiresAt: refreshExpiry },
      });
      expect(mockRefreshTokenService.issue).toHaveBeenCalledWith(1);
    });

    it('should throw UnauthorizedException if user is not found', async () => {
      mockUserService.findByEmailWithPassword.mockRejectedValue(
        new Error('Not found'),
      );

      await expect(service.login(loginDto)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should throw UnauthorizedException if password is invalid', async () => {
      mockUserService.findByEmailWithPassword.mockResolvedValue(mockUser);
      (bcrypt.compare as jest.Mock).mockResolvedValue(false);

      await expect(service.login(loginDto)).rejects.toThrow(
        UnauthorizedException,
      );
      expect(mockRefreshTokenService.issue).not.toHaveBeenCalled();
    });
  });

  describe('refresh', () => {
    it('rotates the refresh token and signs a new access token', async () => {
      mockRefreshTokenService.rotate.mockResolvedValue({
        userId: 3,
        token: 'refresh-2',
        expiresAt: refreshExpiry,
      });
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 3,
        email: 'a@test.com',
        name: 'A',
      });
      mockJwtService.sign.mockReturnValue('new-access');

      const result = await service.refresh('refresh-1');

      expect(mockRefreshTokenService.rotate).toHaveBeenCalledWith('refresh-1');
      expect(mockJwtService.sign).toHaveBeenCalledWith({
        sub: 3,
        email: 'a@test.com',
      });
      expect(result).toEqual({
        response: {
          token: 'new-access',
          user: { id: 3, email: 'a@test.com', name: 'A' },
        },
        refreshToken: { token: 'refresh-2', expiresAt: refreshExpiry },
      });
    });

    it('rejects when the user no longer exists', async () => {
      mockRefreshTokenService.rotate.mockResolvedValue({
        userId: 3,
        token: 'refresh-2',
        expiresAt: refreshExpiry,
      });
      mockPrisma.user.findUnique.mockResolvedValue(null);

      await expect(service.refresh('refresh-1')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('passes rotation failures through', async () => {
      mockRefreshTokenService.rotate.mockRejectedValue(
        new UnauthorizedException(),
      );

      await expect(service.refresh(undefined)).rejects.toThrow(
        UnauthorizedException,
      );
      expect(mockJwtService.sign).not.toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    it('revokes the session behind the cookie', async () => {
      await service.logout('refresh-1');
      expect(mockRefreshTokenService.revoke).toHaveBeenCalledWith('refresh-1');
    });
  });

  describe('forgotPassword', () => {
    it('returns the generic message without sending mail for unknown emails', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);

      const result = await service.forgotPassword({ email: 'nobody@test.com' });

      expect(result).toEqual({ message: FORGOT_PASSWORD_MESSAGE });
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
      expect(mockMailService.sendPasswordResetEmail).not.toHaveBeenCalled();
    });

    it('stores a hashed token and mails a reset link', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 7,
        email: 'test@test.com',
      });
      mockPrisma.$transaction.mockResolvedValue([]);

      const result = await service.forgotPassword({ email: 'test@test.com' });

      expect(result).toEqual({ message: FORGOT_PASSWORD_MESSAGE });
      expect(mockPrisma.passwordResetToken.deleteMany).toHaveBeenCalledWith({
        where: { userId: 7 },
      });

      const [to, url] = mockMailService.sendPasswordResetEmail.mock
        .calls[0] as [string, string];
      expect(to).toBe('test@test.com');
      const match =
        /^http:\/\/app\.test\/reset-password\?token=([a-f0-9]{64})$/.exec(url);
      expect(match).not.toBeNull();

      const [created] = mockPrisma.passwordResetToken.create.mock.calls[0] as [
        { data: { userId: number; tokenHash: string; expiresAt: Date } },
      ];
      expect(created.data.userId).toBe(7);
      expect(created.data.tokenHash).toBe(
        createHash('sha256').update(match![1]).digest('hex'),
      );
      expect(created.data.expiresAt.getTime()).toBeGreaterThan(Date.now());
    });
  });

  describe('resetPassword', () => {
    const dto = { token: 'abc', password: 'NewPassword1!' };

    it('updates the password and removes the user tokens', async () => {
      mockPrisma.passwordResetToken.findUnique.mockResolvedValue({
        userId: 7,
        usedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
      });
      (bcrypt.hash as jest.Mock).mockResolvedValue('new-hash');
      mockPrisma.$transaction.mockResolvedValue([]);

      const result = await service.resetPassword(dto);

      expect(result).toEqual({ message: RESET_PASSWORD_MESSAGE });
      expect(mockPrisma.passwordResetToken.findUnique).toHaveBeenCalledWith({
        where: { tokenHash: createHash('sha256').update('abc').digest('hex') },
      });
      expect(bcrypt.hash).toHaveBeenCalledWith('NewPassword1!', 10);
      expect(mockPrisma.user.update).toHaveBeenCalledWith({
        where: { id: 7 },
        data: { password: 'new-hash' },
      });
      expect(mockPrisma.passwordResetToken.deleteMany).toHaveBeenCalledWith({
        where: { userId: 7 },
      });
      expect(mockRefreshTokenService.revokeAllForUser).toHaveBeenCalledWith(7);
    });

    it('rejects an unknown token', async () => {
      mockPrisma.passwordResetToken.findUnique.mockResolvedValue(null);

      await expect(service.resetPassword(dto)).rejects.toThrow(
        BadRequestException,
      );
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects an expired token', async () => {
      mockPrisma.passwordResetToken.findUnique.mockResolvedValue({
        userId: 7,
        usedAt: null,
        expiresAt: new Date(Date.now() - 1000),
      });

      await expect(service.resetPassword(dto)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('rejects a used token', async () => {
      mockPrisma.passwordResetToken.findUnique.mockResolvedValue({
        userId: 7,
        usedAt: new Date(),
        expiresAt: new Date(Date.now() + 60_000),
      });

      await expect(service.resetPassword(dto)).rejects.toThrow(
        BadRequestException,
      );
    });
  });
  describe('signInWithGitHub', () => {
    const profile = {
      id: '42',
      username: 'octo',
      name: 'Octo Cat',
      avatarUrl: 'https://avatars.example/42',
      verifiedEmail: 'octo@example.com',
    };
    const issued = { token: 'refresh-gh', expiresAt: refreshExpiry };

    beforeEach(() => {
      mockJwtService.sign.mockReturnValue('access-gh');
      mockRefreshTokenService.issue.mockResolvedValue(issued);
    });

    it('signs in an account already linked to the GitHub user', async () => {
      const user = {
        id: 7,
        email: 'me@example.com',
        name: 'Me',
        avatarUrl: 'https://mine.example/me.png',
      };
      mockPrisma.user.findUnique.mockResolvedValueOnce(user);
      mockPrisma.user.update.mockResolvedValue(user);

      const result = await service.signInWithGitHub(profile);

      expect(mockPrisma.user.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { githubId: '42' } }),
      );
      // Keeps the user's own avatar, refreshes the username.
      expect(mockPrisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 7 },
          data: { githubUsername: 'octo' },
        }),
      );
      expect(mockPrisma.user.create).not.toHaveBeenCalled();
      expect(mockRefreshTokenService.issue).toHaveBeenCalledWith(7);
      expect(result).toEqual({
        response: {
          token: 'access-gh',
          user: { id: 7, email: 'me@example.com', name: 'Me' },
        },
        refreshToken: issued,
      });
    });

    it('links an existing account with the same verified email', async () => {
      mockPrisma.user.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: 3,
          email: 'octo@example.com',
          name: 'Existing',
          avatarUrl: null,
          githubId: null,
        });
      mockPrisma.user.update.mockResolvedValue({
        id: 3,
        email: 'octo@example.com',
        name: 'Existing',
        avatarUrl: profile.avatarUrl,
      });

      const result = await service.signInWithGitHub(profile);

      expect(mockPrisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 3 },
          data: {
            githubId: '42',
            githubUsername: 'octo',
            avatarUrl: profile.avatarUrl,
          },
        }),
      );
      // The account keeps its own name.
      expect(result.response.user.name).toBe('Existing');
      expect(mockPrisma.user.create).not.toHaveBeenCalled();
    });

    it('creates an account with the GitHub name, avatar and username', async () => {
      mockPrisma.user.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null);
      (bcrypt.hash as jest.Mock).mockResolvedValue('random-hash');
      mockPrisma.user.create.mockResolvedValue({
        id: 9,
        email: 'octo@example.com',
        name: 'Octo Cat',
        avatarUrl: profile.avatarUrl,
      });

      await service.signInWithGitHub(profile);

      expect(mockPrisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            email: 'octo@example.com',
            name: 'Octo Cat',
            password: 'random-hash',
            avatarUrl: profile.avatarUrl,
            githubId: '42',
            githubUsername: 'octo',
          },
        }),
      );
      expect(mockRefreshTokenService.issue).toHaveBeenCalledWith(9);
    });

    it('refuses a new GitHub user without a verified email', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(null);

      await expect(
        service.signInWithGitHub({ ...profile, verifiedEmail: null }),
      ).rejects.toEqual(new GithubSignInException('no_verified_email'));
      expect(mockRefreshTokenService.issue).not.toHaveBeenCalled();
    });

    it('refuses an email whose account is linked to another GitHub user', async () => {
      mockPrisma.user.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 3, githubId: '99', avatarUrl: null });

      await expect(service.signInWithGitHub(profile)).rejects.toEqual(
        new GithubSignInException('linked_elsewhere'),
      );
      expect(mockPrisma.user.update).not.toHaveBeenCalled();
    });
  });
});
