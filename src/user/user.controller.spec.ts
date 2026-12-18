import { Test, TestingModule } from '@nestjs/testing';
import { UserController } from './user.controller';
import { UserService } from './user.service';

describe('UserController', () => {
  let controller: UserController;
  const mockUserService = {
    create: jest.fn(),
    findAll: jest.fn(),
    findById: jest.fn(),
    findByEmail: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
    updatePreferences: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [UserController],
      providers: [{ provide: UserService, useValue: mockUserService }],
    }).compile();

    controller = module.get<UserController>(UserController);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('updatePreferences', () => {
    it('saves the preferences of the signed-in user', async () => {
      mockUserService.updatePreferences.mockResolvedValue({
        theme: 'system',
        language: 'en',
      });

      const result = await controller.updatePreferences(
        { userId: 3, email: 'a@b.co' },
        { theme: 'system' },
      );

      expect(mockUserService.updatePreferences).toHaveBeenCalledWith(3, {
        theme: 'system',
      });
      expect(result).toEqual({ theme: 'system', language: 'en' });
    });
  });
});
