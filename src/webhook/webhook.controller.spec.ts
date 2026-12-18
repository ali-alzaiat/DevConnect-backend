import { Test } from '@nestjs/testing';
import { WebhookController } from './webhook.controller';
import { WebhookService } from './webhook.service';

describe('WebhookController', () => {
  const service = {
    list: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
    listDeliveries: jest.fn(),
    sendTest: jest.fn(),
  };
  let controller: WebhookController;
  const user = { userId: 2, email: 'u@x.dev' };

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      controllers: [WebhookController],
      providers: [{ provide: WebhookService, useValue: service }],
    }).compile();
    controller = module.get(WebhookController);
  });

  it('passes the signed-in user to the service', async () => {
    await controller.listWebhooks(user);
    expect(service.list).toHaveBeenCalledWith(2);
    await controller.updateWebhook(user, 5, { active: false });
    expect(service.update).toHaveBeenCalledWith(2, 5, { active: false });
    await controller.testWebhook(user, 5);
    expect(service.sendTest).toHaveBeenCalledWith(2, 5);
    await controller.listWebhookDeliveries(user, 5);
    expect(service.listDeliveries).toHaveBeenCalledWith(2, 5);
    await controller.deleteWebhook(user, 5);
    expect(service.remove).toHaveBeenCalledWith(2, 5);
  });
});
