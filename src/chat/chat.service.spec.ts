import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { ChatService } from './chat.service';
import { ConfigService } from '@nestjs/config';
import { ChatPresenceService } from './chat-presence.service';

const now = new Date('2026-12-18T10:00:00Z');

const makeMessage = (id: number, authorId = 2) => ({
  id,
  chatId: 1,
  content: `message ${id}`,
  createdAt: now,
  editedAt: null as Date | null,
  deletedAt: null as Date | null,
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
    $queryRaw: jest.Mock;
  };

  beforeEach(async () => {
    prisma = {
      chat: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      chatMember: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        count: jest.fn(),
      },
      message: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
      },
      user: { count: jest.fn(), findMany: jest.fn() },
      $transaction: jest.fn((fn: (tx: unknown) => unknown) => fn(prisma)),
      $queryRaw: jest.fn().mockResolvedValue([]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ChatService,
        ChatPresenceService,
        { provide: PrismaService, useValue: prisma },
        { provide: ConfigService, useValue: { get: () => undefined } },
      ],
    }).compile();

    service = module.get(ChatService);
    presence = module.get(ChatPresenceService);
  });

  describe('findPeople', () => {
    it('returns everyone except the current user, id and name only', async () => {
      prisma.user.findMany.mockResolvedValue([{ id: 2, name: 'Sara' }]);
      await expect(service.findPeople(1)).resolves.toEqual([
        { id: 2, name: 'Sara' },
      ]);
      expect(prisma.user.findMany).toHaveBeenCalledWith({
        where: { id: { not: 1 } },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        take: 20,
        select: { id: true, name: true },
      });
    });

    it('filters by name and respects the limit', async () => {
      prisma.user.findMany.mockResolvedValue([]);
      await service.findPeople(1, { q: 'sa', limit: 5 });
      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: { not: 1 }, name: { contains: 'sa' } },
          take: 5,
        }),
      );
    });
  });

  describe('getChats', () => {
    it('names direct chats after the other member and reports unread and online', async () => {
      prisma.chat.findMany.mockResolvedValue([makeChat()]);
      // MySQL COUNT(*) comes back as a bigint
      prisma.$queryRaw.mockResolvedValue([{ chatId: 1, unread: BigInt(3) }]);
      await presence.connect(2);

      const page = await service.getChats(1);

      expect(prisma.chat.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { AND: [{ members: { some: { userId: 1 } } }] },
          orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
          take: 31,
        }),
      );
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
      expect(page.nextCursor).toBeNull();
      expect(page.data[0]).toMatchObject({
        id: 1,
        name: 'Sara',
        isGroup: false,
        unreadCount: 3,
        members: [{ id: 2, name: 'Sara', online: true }],
        lastMessage: { id: 5, content: 'message 5', author: { id: 2 } },
      });
    });

    it('counts unread for the whole page in one query', async () => {
      prisma.chat.findMany.mockResolvedValue([
        makeChat({ id: 1 }),
        makeChat({ id: 2 }),
        makeChat({ id: 3 }),
      ]);
      prisma.$queryRaw.mockResolvedValue([
        { chatId: 1, unread: BigInt(2) },
        { chatId: 3, unread: BigInt(7) },
      ]);

      const page = await service.getChats(1);

      expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
      expect(page.data.map((c) => c.unreadCount)).toEqual([2, 0, 7]);
    });

    it('uses the group name and handles chats without messages', async () => {
      prisma.chat.findMany.mockResolvedValue([
        makeChat({ name: 'Dev Team', messages: [] }),
      ]);

      const { data } = await service.getChats(1);

      expect(data[0].name).toBe('Dev Team');
      expect(data[0].isGroup).toBe(true);
      expect(data[0].lastMessage).toBeNull();
      expect(data[0].members[0].online).toBe(false);
    });

    it('returns a cursor that continues after the last chat', async () => {
      const older = new Date('2026-12-17T10:00:00Z');
      prisma.chat.findMany.mockResolvedValueOnce([
        makeChat({ id: 9 }),
        makeChat({ id: 4, updatedAt: older }),
        makeChat({ id: 2, updatedAt: older }),
      ]);

      const first = await service.getChats(1, { limit: 2 });
      expect(first.data.map((c) => c.id)).toEqual([9, 4]);
      expect(first.nextCursor).toEqual(expect.any(String));

      prisma.chat.findMany.mockResolvedValueOnce([]);
      await service.getChats(1, { limit: 2, cursor: first.nextCursor! });
      expect(prisma.chat.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: {
            AND: [
              { members: { some: { userId: 1 } } },
              {
                OR: [
                  { updatedAt: { lt: older } },
                  { updatedAt: older, id: { lt: 4 } },
                ],
              },
            ],
          },
        }),
      );
    });

    it('rejects a cursor it did not produce', async () => {
      await expect(service.getChats(1, { cursor: 'nonsense' })).rejects.toThrow(
        BadRequestException,
      );
    });

    it('searches group names and other members', async () => {
      prisma.chat.findMany.mockResolvedValue([]);

      await service.getChats(1, { q: 'sara' });

      expect(prisma.chat.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: [
              { members: { some: { userId: 1 } } },
              {
                OR: [
                  { name: { contains: 'sara' } },
                  {
                    members: {
                      some: {
                        userId: { not: 1 },
                        user: { name: { contains: 'sara' } },
                      },
                    },
                  },
                ],
              },
            ],
          },
        }),
      );
      expect(prisma.$queryRaw).not.toHaveBeenCalled();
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
        editedAt: null,
        deleted: false,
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
    const earlier = new Date('2026-12-18T09:00:00Z');

    it('marks everything read when no message is given', async () => {
      prisma.chatMember.findUnique.mockResolvedValue({ lastReadAt: earlier });

      await service.markRead(1, 1);

      expect(prisma.chatMember.update).toHaveBeenCalledWith({
        where: { chatId_userId: { chatId: 1, userId: 1 } },
        data: { lastReadAt: expect.any(Date) as Date },
      });
    });

    it('marks read only up to the given message', async () => {
      prisma.chatMember.findUnique.mockResolvedValue({ lastReadAt: earlier });
      prisma.message.findFirst.mockResolvedValue({ createdAt: now });

      await service.markRead(1, 1, 5);

      expect(prisma.message.findFirst).toHaveBeenCalledWith({
        where: { id: 5, chatId: 1 },
        select: { createdAt: true },
      });
      expect(prisma.chatMember.update).toHaveBeenCalledWith({
        where: { chatId_userId: { chatId: 1, userId: 1 } },
        data: { lastReadAt: now },
      });
    });

    it('never moves the read point backwards', async () => {
      prisma.chatMember.findUnique.mockResolvedValue({ lastReadAt: now });
      prisma.message.findFirst.mockResolvedValue({ createdAt: earlier });

      await service.markRead(1, 1, 2);

      expect(prisma.chatMember.update).not.toHaveBeenCalled();
    });

    it('throws NotFound for a message from another chat', async () => {
      prisma.chatMember.findUnique.mockResolvedValue({ lastReadAt: earlier });
      prisma.message.findFirst.mockResolvedValue(null);

      await expect(service.markRead(1, 1, 99)).rejects.toThrow(
        NotFoundException,
      );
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

  describe('editMessage and deleteMessage', () => {
    beforeEach(() => {
      prisma.chatMember.findUnique.mockResolvedValue({ lastReadAt: now });
    });

    it('edits your own message and marks it edited', async () => {
      prisma.message.findFirst.mockResolvedValue({
        authorId: 1,
        deletedAt: null,
      });
      prisma.message.update.mockResolvedValue({
        ...makeMessage(5, 1),
        content: 'fixed',
        editedAt: now,
      });

      const result = await service.editMessage(1, 5, 1, 'fixed');

      expect(prisma.message.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 5 },
          data: { content: 'fixed', editedAt: expect.any(Date) as Date },
        }),
      );
      expect(result).toMatchObject({
        content: 'fixed',
        editedAt: now,
        deleted: false,
      });
    });

    it("refuses to change someone else's message", async () => {
      prisma.message.findFirst.mockResolvedValue({
        authorId: 2,
        deletedAt: null,
      });
      await expect(service.editMessage(1, 5, 1, 'x')).rejects.toThrow(
        ForbiddenException,
      );
      await expect(service.deleteMessage(1, 5, 1)).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.message.update).not.toHaveBeenCalled();
    });

    it('treats missing and already deleted messages as not found', async () => {
      prisma.message.findFirst.mockResolvedValueOnce(null);
      await expect(service.editMessage(1, 5, 1, 'x')).rejects.toThrow(
        NotFoundException,
      );
      prisma.message.findFirst.mockResolvedValueOnce({
        authorId: 1,
        deletedAt: now,
      });
      await expect(service.deleteMessage(1, 5, 1)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('deletes by clearing the content and keeping the row', async () => {
      prisma.message.findFirst.mockResolvedValue({
        authorId: 1,
        deletedAt: null,
      });
      prisma.message.update.mockResolvedValue({
        ...makeMessage(5, 1),
        content: '',
        deletedAt: now,
      });

      const result = await service.deleteMessage(1, 5, 1);

      expect(prisma.message.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { content: '', deletedAt: expect.any(Date) as Date },
        }),
      );
      expect(result).toMatchObject({ content: '', deleted: true });
    });

    it('hides the content of deleted messages when listing them', async () => {
      prisma.message.findMany.mockResolvedValue([
        { ...makeMessage(5), deletedAt: now },
      ]);
      const page = await service.getMessages(1, 1);
      expect(page.data[0]).toMatchObject({ content: '', deleted: true });
    });
  });

  describe('leaveChat', () => {
    beforeEach(() => {
      prisma.chatMember.findUnique.mockResolvedValue({ lastReadAt: now });
    });

    it('removes the member from a group and returns who is left', async () => {
      prisma.chat.findUniqueOrThrow.mockResolvedValue({ name: 'Team' });
      prisma.chatMember.findMany.mockResolvedValue([
        { userId: 2 },
        { userId: 3 },
      ]);

      await expect(service.leaveChat(1, 1)).resolves.toEqual([2, 3]);
      expect(prisma.chatMember.delete).toHaveBeenCalledWith({
        where: { chatId_userId: { chatId: 1, userId: 1 } },
      });
      expect(prisma.chat.delete).not.toHaveBeenCalled();
    });

    it('deletes the group when the last member leaves', async () => {
      prisma.chat.findUniqueOrThrow.mockResolvedValue({ name: 'Team' });
      prisma.chatMember.findMany.mockResolvedValue([]);

      await expect(service.leaveChat(1, 1)).resolves.toEqual([]);
      expect(prisma.chat.delete).toHaveBeenCalledWith({ where: { id: 1 } });
    });

    it('refuses to leave a direct chat', async () => {
      prisma.chat.findUniqueOrThrow.mockResolvedValue({ name: null });
      await expect(service.leaveChat(1, 1)).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.chatMember.delete).not.toHaveBeenCalled();
    });

    it('returns 404 for chats the user is not in', async () => {
      prisma.chatMember.findUnique.mockResolvedValue(null);
      await expect(service.leaveChat(1, 1)).rejects.toThrow(NotFoundException);
    });
  });

  describe('getUnreadTotal', () => {
    it('sums unread messages across chats', async () => {
      prisma.$queryRaw.mockResolvedValue([{ total: BigInt(7) }]);
      await expect(service.getUnreadTotal(1)).resolves.toEqual({ total: 7 });
    });

    it('is zero when there is nothing unread', async () => {
      prisma.$queryRaw.mockResolvedValue([{ total: 0 }]);
      await expect(service.getUnreadTotal(1)).resolves.toEqual({ total: 0 });
    });
  });

  it('isMember checks membership without throwing', async () => {
    prisma.chatMember.count.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    await expect(service.isMember(1, 1)).resolves.toBe(true);
    await expect(service.isMember(1, 9)).resolves.toBe(false);
  });
});
