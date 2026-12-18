import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { NextFunction, Request, Response } from 'express';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { ChatController } from './chat.controller';
import { ChatGateway } from './chat.gateway';
import { ChatService } from './chat.service';

const chat = {
  id: 4,
  name: 'Sara',
  isGroup: false,
  members: [{ id: 2, name: 'Sara', online: false }],
  lastMessage: null,
  unreadCount: 0,
  createdAt: new Date('2026-12-18T10:00:00Z'),
  updatedAt: new Date('2026-12-18T10:00:00Z'),
};

const message = {
  id: 9,
  chatId: 4,
  content: 'hello',
  createdAt: new Date('2026-12-18T10:00:00Z'),
  editedAt: null,
  deleted: false,
  author: { id: 1, name: 'Me' },
};

describe('ChatController', () => {
  let app: INestApplication<App>;
  let chatService: Record<string, jest.Mock>;
  let chatGateway: Record<string, jest.Mock>;

  beforeEach(async () => {
    chatService = {
      getChats: jest.fn().mockResolvedValue({ data: [chat], nextCursor: null }),
      getChat: jest.fn().mockResolvedValue(chat),
      createChat: jest.fn(),
      getMessages: jest
        .fn()
        .mockResolvedValue({ data: [message], nextCursor: null }),
      sendMessage: jest.fn().mockResolvedValue(message),
      markRead: jest.fn().mockResolvedValue(undefined),
      getMemberIds: jest.fn().mockResolvedValue([1, 2]),
      findPeople: jest.fn().mockResolvedValue([{ id: 2, name: 'Sara' }]),
      editMessage: jest.fn().mockResolvedValue({ ...message, content: 'new' }),
      deleteMessage: jest
        .fn()
        .mockResolvedValue({ ...message, content: '', deleted: true }),
      leaveChat: jest.fn().mockResolvedValue([2, 3]),
      getUnreadTotal: jest.fn().mockResolvedValue({ total: 3 }),
    };
    chatGateway = {
      emitMessage: jest.fn(),
      emitChatCreated: jest.fn(),
      emitMessageUpdated: jest.fn(),
      emitMemberLeft: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ChatController],
      providers: [
        { provide: ChatService, useValue: chatService },
        { provide: ChatGateway, useValue: chatGateway },
      ],
    }).compile();

    app = module.createNestApplication();
    // Stand-in for the global JwtAuthGuard, which sets req.user
    app.use((req: Request, _res: Response, next: NextFunction) => {
      (req as Request & { user: unknown }).user = {
        userId: 1,
        email: 'me@example.com',
      };
      next();
    });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('GET /chat lists chats for the current user', async () => {
    const res = await request(app.getHttpServer()).get('/chat').expect(200);
    expect((res.body as { data: unknown[] }).data).toHaveLength(1);
    expect(chatService.getChats).toHaveBeenCalledWith(1, {});
  });

  it('GET /chat passes the cursor, limit and trimmed search', async () => {
    await request(app.getHttpServer())
      .get('/chat?cursor=abc&limit=10&q=%20sara%20')
      .expect(200);
    expect(chatService.getChats).toHaveBeenCalledWith(1, {
      cursor: 'abc',
      limit: 10,
      q: 'sara',
    });
  });

  it('GET /chat rejects a limit over 100', async () => {
    await request(app.getHttpServer()).get('/chat?limit=500').expect(400);
  });

  it('GET /chat/people searches people for any signed-in user', async () => {
    const res = await request(app.getHttpServer())
      .get('/chat/people?q=%20sa%20&limit=5')
      .expect(200);
    expect(res.body).toEqual([{ id: 2, name: 'Sara' }]);
    expect(chatService.findPeople).toHaveBeenCalledWith(1, {
      q: 'sa',
      limit: 5,
    });
    expect(chatService.getChat).not.toHaveBeenCalled();
  });

  it('GET /chat/people rejects a limit over 50', async () => {
    await request(app.getHttpServer())
      .get('/chat/people?limit=100')
      .expect(400);
  });

  it('GET /chat/:id returns a chat', async () => {
    await request(app.getHttpServer()).get('/chat/4').expect(200);
    expect(chatService.getChat).toHaveBeenCalledWith(4, 1);
  });

  it('POST /chat returns 201 and notifies members for a new chat', async () => {
    chatService.createChat.mockResolvedValue({ chat, created: true });

    await request(app.getHttpServer())
      .post('/chat')
      .send({ memberIds: [2] })
      .expect(201);

    expect(chatService.createChat).toHaveBeenCalledWith({ memberIds: [2] }, 1);
    expect(chatGateway.emitChatCreated).toHaveBeenCalledWith([2], 4);
  });

  it('POST /chat returns 200 for an existing direct chat', async () => {
    chatService.createChat.mockResolvedValue({ chat, created: false });

    await request(app.getHttpServer())
      .post('/chat')
      .send({ memberIds: [2] })
      .expect(200);

    expect(chatGateway.emitChatCreated).not.toHaveBeenCalled();
  });

  it('POST /chat validates memberIds', async () => {
    await request(app.getHttpServer())
      .post('/chat')
      .send({ memberIds: [] })
      .expect(400);
    expect(chatService.createChat).not.toHaveBeenCalled();
  });

  it('GET /chat/:id/messages passes the cursor and limit', async () => {
    await request(app.getHttpServer())
      .get('/chat/4/messages?cursor=20&limit=10')
      .expect(200);
    expect(chatService.getMessages).toHaveBeenCalledWith(4, 1, 20, 10);
  });

  it('GET /chat/:id/messages rejects a limit over 100', async () => {
    await request(app.getHttpServer())
      .get('/chat/4/messages?limit=500')
      .expect(400);
  });

  it('POST /chat/:id/messages trims content and broadcasts to members', async () => {
    await request(app.getHttpServer())
      .post('/chat/4/messages')
      .send({ content: '  hello  ' })
      .expect(201);

    expect(chatService.sendMessage).toHaveBeenCalledWith(4, 1, 'hello');
    expect(chatGateway.emitMessage).toHaveBeenCalledWith(
      [1, 2],
      expect.objectContaining({ id: 9 }),
    );
  });

  it('POST /chat/:id/messages rejects blank content', async () => {
    await request(app.getHttpServer())
      .post('/chat/4/messages')
      .send({ content: '   ' })
      .expect(400);
    expect(chatService.sendMessage).not.toHaveBeenCalled();
  });

  it('POST /chat/:id/read returns 204', async () => {
    await request(app.getHttpServer()).post('/chat/4/read').expect(204);
    expect(chatService.markRead).toHaveBeenCalledWith(4, 1, undefined);
  });

  it('POST /chat/:id/read can stop at a message', async () => {
    await request(app.getHttpServer())
      .post('/chat/4/read')
      .send({ lastMessageId: 12 })
      .expect(204);
    expect(chatService.markRead).toHaveBeenCalledWith(4, 1, 12);
  });

  it('GET /chat/unread returns the unread total', async () => {
    const res = await request(app.getHttpServer())
      .get('/chat/unread')
      .expect(200);
    expect(res.body).toEqual({ total: 3 });
    expect(chatService.getUnreadTotal).toHaveBeenCalledWith(1);
    expect(chatService.getChat).not.toHaveBeenCalled();
  });

  it('PATCH /chat/:id/messages/:messageId edits and notifies members', async () => {
    await request(app.getHttpServer())
      .patch('/chat/4/messages/9')
      .send({ content: ' new ' })
      .expect(200);
    expect(chatService.editMessage).toHaveBeenCalledWith(4, 9, 1, 'new');
    expect(chatGateway.emitMessageUpdated).toHaveBeenCalledWith(
      [1, 2],
      expect.objectContaining({ content: 'new' }),
    );
  });

  it('PATCH /chat/:id/messages/:messageId rejects blank content', async () => {
    await request(app.getHttpServer())
      .patch('/chat/4/messages/9')
      .send({ content: '  ' })
      .expect(400);
    expect(chatService.editMessage).not.toHaveBeenCalled();
  });

  it('DELETE /chat/:id/messages/:messageId deletes and notifies members', async () => {
    const res = await request(app.getHttpServer())
      .delete('/chat/4/messages/9')
      .expect(200);
    expect((res.body as { deleted: boolean }).deleted).toBe(true);
    expect(chatService.deleteMessage).toHaveBeenCalledWith(4, 9, 1);
    expect(chatGateway.emitMessageUpdated).toHaveBeenCalled();
  });

  it('DELETE /chat/:id/members/me leaves and tells the others', async () => {
    await request(app.getHttpServer()).delete('/chat/4/members/me').expect(204);
    expect(chatService.leaveChat).toHaveBeenCalledWith(4, 1);
    expect(chatGateway.emitMemberLeft).toHaveBeenCalledWith([2, 3], 4, 1);
  });
});
