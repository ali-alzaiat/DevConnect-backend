import { JwtService } from '@nestjs/jwt';
import { ChatGateway, TYPING_THROTTLE_MS } from './chat.gateway';
import { ConfigService } from '@nestjs/config';
import { ChatPresenceService } from './chat-presence.service';
import { ChatService } from './chat.service';

describe('ChatGateway', () => {
  let gateway: ChatGateway;
  let jwtService: { verify: jest.Mock };
  let chatService: {
    getContactIds: jest.Mock;
    isMember: jest.Mock;
    getMemberIds: jest.Mock;
  };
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
    chatService = {
      getContactIds: jest.fn().mockResolvedValue([2, 3]),
      isMember: jest.fn().mockResolvedValue(true),
      getMemberIds: jest.fn().mockResolvedValue([1, 2, 3]),
    };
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
      editedAt: null,
      deleted: false,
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

  it('emits message:updated to every member room', () => {
    const message = {
      id: 1,
      chatId: 4,
      content: '',
      createdAt: new Date(),
      editedAt: null,
      deleted: true,
      author: { id: 1, name: 'Me' },
    };
    gateway.emitMessageUpdated([1, 2], message);
    expect(emit).toHaveBeenCalledWith('message:updated', message);
  });

  it('tells the remaining members and the leaver who left', () => {
    gateway.emitMemberLeft([2, 3], 4, 1);
    expect(to).toHaveBeenCalledWith(['user:2', 'user:3', 'user:1']);
    expect(emit).toHaveBeenCalledWith('chat:member-left', {
      chatId: 4,
      userId: 1,
    });
  });

  describe('typing', () => {
    const typingClient = () => {
      const client = makeClient('t');
      client.data.userId = 1;
      return client;
    };

    it('relays typing to the other members only', async () => {
      await gateway.handleTyping(typingClient() as never, { chatId: 4 });
      expect(chatService.isMember).toHaveBeenCalledWith(4, 1);
      expect(to).toHaveBeenCalledWith(['user:2', 'user:3']);
      expect(emit).toHaveBeenCalledWith('typing', { chatId: 4, userId: 1 });
    });

    it('ignores chats the user is not in', async () => {
      chatService.isMember.mockResolvedValue(false);
      await gateway.handleTyping(typingClient() as never, { chatId: 4 });
      expect(emit).not.toHaveBeenCalled();
    });

    it('drops typing events sent faster than the throttle window', async () => {
      const now = jest.spyOn(Date, 'now').mockReturnValue(1_000);
      try {
        const client = typingClient();
        await gateway.handleTyping(client as never, { chatId: 4 });
        await gateway.handleTyping(client as never, { chatId: 4 });
        expect(emit).toHaveBeenCalledTimes(1);
        expect(chatService.isMember).toHaveBeenCalledTimes(1);

        // A different chat has its own window
        await gateway.handleTyping(client as never, { chatId: 5 });
        expect(emit).toHaveBeenCalledTimes(2);

        now.mockReturnValue(1_000 + TYPING_THROTTLE_MS);
        await gateway.handleTyping(client as never, { chatId: 4 });
        expect(emit).toHaveBeenCalledTimes(3);
      } finally {
        now.mockRestore();
      }
    });

    it('ignores bad payloads and unauthenticated sockets', async () => {
      await gateway.handleTyping(typingClient() as never, { chatId: 'x' });
      await gateway.handleTyping(typingClient() as never, null);
      await gateway.handleTyping(makeClient() as never, { chatId: 4 });
      expect(chatService.isMember).not.toHaveBeenCalled();
      expect(emit).not.toHaveBeenCalled();
    });
  });
});
