import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { UserService } from 'src/user/user.service';
import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { REFRESH_COOKIE_NAME } from './refresh-cookie';

describe('AuthController', () => {
  let controller: AuthController;
  const mockAuthService = {
    login: jest.fn(),
    signup: jest.fn(),
    forgotPassword: jest.fn(),
    resetPassword: jest.fn(),
    refresh: jest.fn(),
    logout: jest.fn(),
  };
  const mockConfigService = { get: jest.fn(() => undefined) };
  const mockResponse = () =>
    ({ cookie: jest.fn(), clearCookie: jest.fn() }) as unknown as Response & {
      cookie: jest.Mock;
      clearCookie: jest.Mock;
    };
  const requestWithCookie = (value?: string) =>
    ({
      cookies: value ? { [REFRESH_COOKIE_NAME]: value } : {},
    }) as unknown as Request;
  const expiresAt = new Date('2027-01-01T00:00:00Z');
  const session = {
    response: { token: 'access', user: { id: 1, email: 'a@b.c', name: 'A' } },
    refreshToken: { token: 'refresh', expiresAt },
  };
  const cookieOptions = {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/v1/auth',
  };
  const mockUserService = {
    findById: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: mockAuthService },
        { provide: UserService, useValue: mockUserService },
        { provide: ConfigService, useValue: mockConfigService },
      ],
    }).compile();

    controller = module.get<AuthController>(AuthController);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('forwards forgot-password requests to the service', async () => {
    mockAuthService.forgotPassword.mockResolvedValue({ message: 'ok' });

    await expect(
      controller.forgotPassword({ email: 'test@test.com' }),
    ).resolves.toEqual({ message: 'ok' });
    expect(mockAuthService.forgotPassword).toHaveBeenCalledWith({
      email: 'test@test.com',
    });
  });

  it('forwards reset-password requests to the service', async () => {
    const dto = { token: 'abc', password: 'NewPassword1!' };
    mockAuthService.resetPassword.mockResolvedValue({ message: 'done' });

    await expect(controller.resetPassword(dto)).resolves.toEqual({
      message: 'done',
    });
    expect(mockAuthService.resetPassword).toHaveBeenCalledWith(dto);
  });

  it('login returns the access token and sets the refresh cookie', async () => {
    mockAuthService.login.mockResolvedValue(session);
    const res = mockResponse();

    await expect(
      controller.login({ email: 'a@b.c', password: 'x' }, res),
    ).resolves.toEqual(session.response);
    expect(res.cookie).toHaveBeenCalledWith(REFRESH_COOKIE_NAME, 'refresh', {
      ...cookieOptions,
      expires: expiresAt,
    });
  });

  it('refresh reads the cookie and sets the rotated one', async () => {
    mockAuthService.refresh.mockResolvedValue(session);
    const res = mockResponse();

    await expect(
      controller.refreshToken(requestWithCookie('old'), res),
    ).resolves.toEqual(session.response);
    expect(mockAuthService.refresh).toHaveBeenCalledWith('old');
    expect(res.cookie).toHaveBeenCalledWith(
      REFRESH_COOKIE_NAME,
      'refresh',
      expect.objectContaining({ httpOnly: true, expires: expiresAt }),
    );
  });

  it('refresh clears the cookie when the session is invalid', async () => {
    mockAuthService.refresh.mockRejectedValue(new UnauthorizedException());
    const res = mockResponse();

    await expect(
      controller.refreshToken(requestWithCookie(), res),
    ).rejects.toThrow(UnauthorizedException);
    expect(mockAuthService.refresh).toHaveBeenCalledWith(undefined);
    expect(res.clearCookie).toHaveBeenCalledWith(
      REFRESH_COOKIE_NAME,
      cookieOptions,
    );
  });

  it('logout revokes the session and clears the cookie', async () => {
    const res = mockResponse();

    await controller.logout(requestWithCookie('old'), res);

    expect(mockAuthService.logout).toHaveBeenCalledWith('old');
    expect(res.clearCookie).toHaveBeenCalledWith(
      REFRESH_COOKIE_NAME,
      cookieOptions,
    );
  });
});
