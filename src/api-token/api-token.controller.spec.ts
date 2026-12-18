import { Test } from '@nestjs/testing';
import { ApiTokenController } from './api-token.controller';
import { ApiTokenService } from './api-token.service';

describe('ApiTokenController', () => {
  const service = { list: jest.fn(), create: jest.fn(), revoke: jest.fn() };
  let controller: ApiTokenController;
  const user = { userId: 4, email: 'u@x.dev' };

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      controllers: [ApiTokenController],
      providers: [{ provide: ApiTokenService, useValue: service }],
    }).compile();
    controller = module.get(ApiTokenController);
  });

  it('passes the signed-in user to the service', async () => {
    await controller.listApiTokens(user);
    expect(service.list).toHaveBeenCalledWith(4);
    const body = { name: 'n', scopes: ['articles:read' as const] };
    await controller.createApiToken(user, body);
    expect(service.create).toHaveBeenCalledWith(4, body);
    await controller.revokeApiToken(user, 2);
    expect(service.revoke).toHaveBeenCalledWith(4, 2);
  });
});
