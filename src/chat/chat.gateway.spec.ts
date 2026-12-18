import { JwtService } from '@nestjs/jwt';
import { ChatGateway } from './chat.gateway';
import { ConfigService } from '@nestjs/config';
import { ChatPresenceService } from './chat-presence.service';
import { ChatService } from './chat.service';

describe('ChatGateway', () => {
  let gateway: ChatGateway;
  let jwtService: { verify: jest.Mock };
  let chatService: { getContactIds: jest.Mock };
  let emit: jest.Mock;
  let to: jest.Mock;

  const makeClient = (token?: string) => ({
    handshake: { auth: token ? { token } : {} },
    data: {} as { userId?: number },
    join: jest.fn(),
    disconnect: jest.fn(),
  });

  beforeEach(() => {
    jwtService = { verify: jest.fn() };
    chatService = { getContactIds: jest.fn().mockResolvedValue([2, 3]) };
    emit = jest.fn();
    to = jest.fn(() => ({ emit }));
    gateway = new ChatGateway(
      jwtService as unknown as JwtService,
      chatService as unknown as ChatService,
      new ChatPresenceService({
        get: () => undefined,
      } as unknown as ConfigService),
    );
    gateway.server = { to } as unknown as ChatGateway['server'];
  });

  it('disconnects sockets without a token', async () => {
    const client = makeClient();
    await gateway.handleConnection(client as never);
    expect(client.disconnect).toHaveBeenCalledWith(true);
    expect(client.join).not.toHaveBeenCalled();
  });

  it('disconnects sockets with an invalid token', async () => {
    jwtService.verify.mockImplementation(() => {
      throw new Error('bad token');
    });
    const client = makeClient('bad');
    await gateway.handleConnection(client as never);
    expect(client.disconnect).toHaveBeenCalledWith(true);
  });

  it('joins the user room and tells contacts the user came online once', async () => {
    jwtService.verify.mockReturnValue({ sub: 1 });
    const first = makeClient('ok');
    const second = makeClient('ok');

    await gateway.handleConnection(first as never);
    await gateway.handleConnection(second as never);

    expect(first.join).toHaveBeenCalledWith('user:1');
    expect(first.data.userId).toBe(1);
    expect(to).toHaveBeenCalledTimes(1);
    expect(to).toHaveBeenCalledWith(['user:2', 'user:3']);
    expect(emit).toHaveBeenCalledWith('presence:update', {
      userId: 1,
      online: true,
    });

    await gateway.handleDisconnect(first as never);
    expect(emit).toHaveBeenCalledTimes(1);
    await gateway.handleDisconnect(second as never);
    expect(emit).toHaveBeenLastCalledWith('presence:update', {
      userId: 1,
      online: false,
    });
  });

  it('emits new messages to every member room', () => {
    const message = {
      id: 1,
      chatId: 4,
      content: 'hi',
      createdAt: new Date(),
      author: { id: 1, name: 'Me' },
    };
    gateway.emitMessage([1, 2], message);
    expect(to).toHaveBeenCalledWith(['user:1', 'user:2']);
    expect(emit).toHaveBeenCalledWith('message:new', message);
  });

  it('emits chat:new to added members', () => {
    gateway.emitChatCreated([2], 4);
    expect(to).toHaveBeenCalledWith(['user:2']);
    expect(emit).toHaveBeenCalledWith('chat:new', { chatId: 4 });
  });
});
