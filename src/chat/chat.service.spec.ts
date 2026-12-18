import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { ChatService } from './chat.service';
import { ChatPresenceService } from './chat-presence.service';

const now = new Date('2026-12-18T10:00:00Z');

const makeMessage = (id: number, authorId = 2) => ({
  id,
  chatId: 1,
  content: `message ${id}`,
  createdAt: now,
  authorId,
  author: { id: authorId, name: authorId === 1 ? 'Me' : 'Sara' },
});

const makeChat = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  name: null,
  createdAt: now,
  updatedAt: now,
  members: [
    {
      chatId: 1,
      userId: 1,
      joinedAt: now,
      lastReadAt: now,
      user: { id: 1, name: 'Me' },
    },
    {
      chatId: 1,
      userId: 2,
      joinedAt: now,
      lastReadAt: now,
      user: { id: 2, name: 'Sara' },
    },
  ],
  messages: [makeMessage(5)],
  ...overrides,
});

describe('ChatService', () => {
  let service: ChatService;
  let presence: ChatPresenceService;
  let prisma: {
    chat: Record<string, jest.Mock>;
    chatMember: Record<string, jest.Mock>;
    message: Record<string, jest.Mock>;
    user: Record<string, jest.Mock>;
    $transaction: jest.Mock;
  };

  beforeEach(async () => {
    prisma = {
      chat: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      chatMember: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
      },
      message: {
        findMany: jest.fn(),
        create: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
      },
      user: { count: jest.fn() },
      $transaction: jest.fn((fn: (tx: unknown) => unknown) => fn(prisma)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ChatService,
        ChatPresenceService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get(ChatService);
    presence = module.get(ChatPresenceService);
  });

  describe('getChats', () => {
    it('names direct chats after the other member and reports unread and online', async () => {
      prisma.chat.findMany.mockResolvedValue([makeChat()]);
      prisma.message.count.mockResolvedValue(3);
      presence.connect(2);

      const [chat] = await service.getChats(1);

      expect(prisma.chat.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { members: { some: { userId: 1 } } },
          orderBy: { updatedAt: 'desc' },
        }),
      );
      expect(prisma.message.count).toHaveBeenCalledWith({
        where: {
          chatId: 1,
          createdAt: { gt: now },
          NOT: { authorId: 1 },
        },
      });
      expect(chat).toMatchObject({
        id: 1,
        name: 'Sara',
        isGroup: false,
        unreadCount: 3,
        members: [{ id: 2, name: 'Sara', online: true }],
        lastMessage: { id: 5, content: 'message 5', author: { id: 2 } },
      });
    });

    it('uses the group name and handles chats without messages', async () => {
      prisma.chat.findMany.mockResolvedValue([
        makeChat({ name: 'Dev Team', messages: [] }),
      ]);

      const [chat] = await service.getChats(1);

      expect(chat.name).toBe('Dev Team');
      expect(chat.isGroup).toBe(true);
      expect(chat.lastMessage).toBeNull();
      expect(chat.members[0].online).toBe(false);
    });
  });

  describe('getChat', () => {
    it('throws NotFound when the user is not a member', async () => {
      prisma.chat.findFirst.mockResolvedValue(null);
      await expect(service.getChat(1, 9)).rejects.toThrow(NotFoundException);
    });
  });

  describe('createChat', () => {
    it('rejects a chat with only the current user', async () => {
      await expect(service.createChat({ memberIds: [1] }, 1)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('requires a name for group chats', async () => {
      await expect(
        service.createChat({ memberIds: [2, 3] }, 1),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws NotFound when a member does not exist', async () => {
      prisma.user.count.mockResolvedValue(0);
      await expect(service.createChat({ memberIds: [2] }, 1)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('returns an existing direct chat instead of creating a duplicate', async () => {
      prisma.user.count.mockResolvedValue(1);
      prisma.chat.findFirst.mockResolvedValue(makeChat());

      const result = await service.createChat({ memberIds: [2] }, 1);

      expect(result.created).toBe(false);
      expect(result.chat.id).toBe(1);
      expect(prisma.chat.create).not.toHaveBeenCalled();
    });

    it('creates a group chat with the current user as a member', async () => {
      prisma.user.count.mockResolvedValue(2);
      prisma.chat.create.mockResolvedValue(
        makeChat({ id: 7, name: 'Dev Team' }),
      );

      const result = await service.createChat(
        { memberIds: [2, 3, 2], name: 'Dev Team' },
        1,
      );

      expect(result.created).toBe(true);
      expect(prisma.chat.findFirst).not.toHaveBeenCalled();
      expect(prisma.chat.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            name: 'Dev Team',
            members: {
              create: [{ userId: 1 }, { userId: 2 }, { userId: 3 }],
            },
          },
        }),
      );
    });
  });

  describe('getMessages', () => {
    beforeEach(() => {
      prisma.chatMember.findUnique.mockResolvedValue({ userId: 1 });
    });

    it('returns the page oldest first with a cursor when more remain', async () => {
      // Prisma returns newest first; limit + 1 rows means another page exists
      prisma.message.findMany.mockResolvedValue([
        makeMessage(10),
        makeMessage(9),
        makeMessage(8),
      ]);

      const page = await service.getMessages(1, 1, 11, 2);

      expect(prisma.message.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { chatId: 1, id: { lt: 11 } },
          orderBy: { id: 'desc' },
          take: 3,
        }),
      );
      expect(page.data.map((m) => m.id)).toEqual([9, 10]);
      expect(page.nextCursor).toBe(9);
    });

    it('returns a null cursor on the last page', async () => {
      prisma.message.findMany.mockResolvedValue([makeMessage(1)]);

      const page = await service.getMessages(1, 1);

      expect(page.nextCursor).toBeNull();
      expect(prisma.message.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { chatId: 1 }, take: 31 }),
      );
    });

    it('throws NotFound for non-members', async () => {
      prisma.chatMember.findUnique.mockResolvedValue(null);
      await expect(service.getMessages(1, 9)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('sendMessage', () => {
    it('creates the message, bumps the chat and marks it read for the sender', async () => {
      prisma.chatMember.findUnique.mockResolvedValue({ userId: 1 });
      prisma.message.create.mockResolvedValue(makeMessage(11, 1));

      const message = await service.sendMessage(1, 1, 'hello');

      expect(prisma.message.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { chatId: 1, authorId: 1, content: 'hello' },
        }),
      );
      expect(prisma.chat.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { updatedAt: now },
      });
      expect(prisma.chatMember.update).toHaveBeenCalledWith({
        where: { chatId_userId: { chatId: 1, userId: 1 } },
        data: { lastReadAt: now },
      });
      expect(message).toEqual({
        id: 11,
        chatId: 1,
        content: 'message 11',
        createdAt: now,
        author: { id: 1, name: 'Me' },
      });
    });

    it('throws NotFound for non-members', async () => {
      prisma.chatMember.findUnique.mockResolvedValue(null);
      await expect(service.sendMessage(1, 9, 'hi')).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('markRead', () => {
    it("updates the member's lastReadAt", async () => {
      prisma.chatMember.findUnique.mockResolvedValue({ userId: 1 });

      await service.markRead(1, 1);

      expect(prisma.chatMember.update).toHaveBeenCalledWith({
        where: { chatId_userId: { chatId: 1, userId: 1 } },
        data: { lastReadAt: expect.any(Date) as Date },
      });
    });
  });

  describe('member lookups', () => {
    it('getMemberIds returns user IDs', async () => {
      prisma.chatMember.findMany.mockResolvedValue([
        { userId: 1 },
        { userId: 2 },
      ]);
      await expect(service.getMemberIds(1)).resolves.toEqual([1, 2]);
    });

    it('getContactIds excludes the user', async () => {
      prisma.chatMember.findMany.mockResolvedValue([{ userId: 2 }]);
      await expect(service.getContactIds(1)).resolves.toEqual([2]);
      expect(prisma.chatMember.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            chat: { members: { some: { userId: 1 } } },
            userId: { not: 1 },
          },
          distinct: ['userId'],
        }),
      );
    });
  });
});
