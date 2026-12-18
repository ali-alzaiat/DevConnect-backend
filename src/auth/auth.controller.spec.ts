import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { UserService } from 'src/user/user.service';

describe('AuthController', () => {
  let controller: AuthController;
  const mockAuthService = {
    login: jest.fn(),
    signup: jest.fn(),
    forgotPassword: jest.fn(),
    resetPassword: jest.fn(),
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
});
