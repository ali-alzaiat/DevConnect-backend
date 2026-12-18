import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { ChatPresenceService } from './chat-presence.service';
import { CreateChatDto } from './dto/create-chat.dto';
import { ChatPageDto, ChatResponseDto } from './dto/chat-response.dto';
import { Prisma } from '@prisma/client';
import {
  ChatMessageDto,
  ChatUserDto,
  MessagePageDto,
  UnreadTotalDto,
} from './dto/chat-message.dto';
import {
  ChatWithRelations,
  chatInclude,
  decodeChatCursor,
  encodeChatCursor,
  mapChatToDTO,
  mapMessageToDTO,
  messageInclude,
} from './chat.util';

const DEFAULT_MESSAGE_LIMIT = 30;
const DEFAULT_CHAT_LIMIT = 30;

@Injectable()
export class ChatService {
  constructor(
    private prisma: PrismaService,
    private presence: ChatPresenceService,
  ) {}

  /** People the user can start a chat with: everyone else, by name. */
  async findPeople(
    userId: number,
    { q, limit = 20 }: { q?: string; limit?: number } = {},
  ): Promise<ChatUserDto[]> {
    return this.prisma.user.findMany({
      where: {
        id: { not: userId },
        ...(q ? { name: { contains: q } } : {}),
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: limit,
      select: { id: true, name: true },
    });
  }

  /**
   * Returns one page of the user's chats, most recently active first.
   * `q` matches the group name or any other member's name.
   */
  async getChats(
    userId: number,
    options: { cursor?: string; limit?: number; q?: string } = {},
  ): Promise<ChatPageDto> {
    const limit = options.limit ?? DEFAULT_CHAT_LIMIT;
    const cursor = options.cursor ? decodeChatCursor(options.cursor) : null;
    if (options.cursor && !cursor) {
      throw new BadRequestException('Invalid cursor');
    }

    const and: Prisma.ChatWhereInput[] = [{ members: { some: { userId } } }];
    if (options.q) {
      and.push({
        OR: [
          { name: { contains: options.q } },
          {
            members: {
              some: {
                userId: { not: userId },
                user: { name: { contains: options.q } },
              },
            },
          },
        ],
      });
    }
    if (cursor) {
      // Keyset paging: everything strictly after the cursor in (updatedAt, id) order
      and.push({
        OR: [
          { updatedAt: { lt: cursor.updatedAt } },
          { updatedAt: cursor.updatedAt, id: { lt: cursor.id } },
        ],
      });
    }

    const chats = await this.prisma.chat.findMany({
      where: { AND: and },
      include: chatInclude,
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });

    const hasMore = chats.length > limit;
    const page = chats.slice(0, limit);
    const unread = await this.countUnread(
      page.map((chat) => chat.id),
      userId,
    );
    const online = await this.presence.onlineUsers(
      page.flatMap((chat) => chat.members.map((member) => member.userId)),
    );
    const last = page.at(-1);

    return {
      data: page.map((chat) =>
        mapChatToDTO(chat, userId, unread.get(chat.id) ?? 0, (id) =>
          online.has(id),
        ),
      ),
      nextCursor:
        hasMore && last
          ? encodeChatCursor({ updatedAt: last.updatedAt, id: last.id })
          : null,
    };
  }

  async getChat(chatId: number, userId: number): Promise<ChatResponseDto> {
    const chat = await this.prisma.chat.findFirst({
      where: { id: chatId, members: { some: { userId } } },
      include: chatInclude,
    });
    if (!chat) throw new NotFoundException('Chat not found');

    return this.toDTO(chat, userId);
  }

  /**
   * Creates a chat with the current user and the given members.
   * A chat without a name between exactly two people is a direct chat:
   * if one already exists between them it is returned instead.
   */
  async createChat(
    dto: CreateChatDto,
    userId: number,
  ): Promise<{ chat: ChatResponseDto; created: boolean }> {
    const otherIds = [...new Set(dto.memberIds)].filter((id) => id !== userId);
    if (otherIds.length === 0) {
      throw new BadRequestException('Add at least one other member');
    }
    if (!dto.name && otherIds.length > 1) {
      throw new BadRequestException('Group chats need a name');
    }

    const found = await this.prisma.user.count({
      where: { id: { in: otherIds } },
    });
    if (found !== otherIds.length) {
      throw new NotFoundException('One or more users were not found');
    }

    if (!dto.name) {
      const [otherId] = otherIds;
      const existing = await this.prisma.chat.findFirst({
        where: {
          name: null,
          AND: [
            { members: { some: { userId } } },
            { members: { some: { userId: otherId } } },
          ],
          members: { every: { userId: { in: [userId, otherId] } } },
        },
        include: chatInclude,
      });
      if (existing) {
        return { chat: await this.toDTO(existing, userId), created: false };
      }
    }

    const chat = await this.prisma.chat.create({
      data: {
        name: dto.name ?? null,
        members: {
          create: [userId, ...otherIds].map((id) => ({ userId: id })),
        },
      },
      include: chatInclude,
    });

    return { chat: await this.toDTO(chat, userId), created: true };
  }

  /** Returns one page of messages, oldest first, ending before `cursor`. */
  async getMessages(
    chatId: number,
    userId: number,
    cursor?: number,
    limit: number = DEFAULT_MESSAGE_LIMIT,
  ): Promise<MessagePageDto> {
    await this.assertMember(chatId, userId);

    const messages = await this.prisma.message.findMany({
      where: { chatId, ...(cursor ? { id: { lt: cursor } } : {}) },
      orderBy: { id: 'desc' },
      take: limit + 1,
      include: messageInclude,
    });

    const hasMore = messages.length > limit;
    const page = messages.slice(0, limit).reverse();

    return {
      data: page.map(mapMessageToDTO),
      nextCursor: hasMore ? page[0].id : null,
    };
  }

  async sendMessage(
    chatId: number,
    userId: number,
    content: string,
  ): Promise<ChatMessageDto> {
    await this.assertMember(chatId, userId);

    const message = await this.prisma.$transaction(async (tx) => {
      const created = await tx.message.create({
        data: { chatId, authorId: userId, content },
        include: messageInclude,
      });
      // Bump the chat to the top of everyone's list
      await tx.chat.update({
        where: { id: chatId },
        data: { updatedAt: created.createdAt },
      });
      // The sender has obviously read up to their own message
      await tx.chatMember.update({
        where: { chatId_userId: { chatId, userId } },
        data: { lastReadAt: created.createdAt },
      });
      return created;
    });

    return mapMessageToDTO(message);
  }

  /**
   * Marks a chat read. With `lastMessageId`, only up to that message, so a
   * message that arrives while the request is in flight stays unread.
   * The read point never moves backwards.
   */
  async markRead(
    chatId: number,
    userId: number,
    lastMessageId?: number,
  ): Promise<void> {
    const member = await this.assertMember(chatId, userId);

    let readUpTo = new Date();
    if (lastMessageId) {
      const message = await this.prisma.message.findFirst({
        where: { id: lastMessageId, chatId },
        select: { createdAt: true },
      });
      if (!message) throw new NotFoundException('Message not found');
      readUpTo = message.createdAt;
    }
    if (readUpTo <= member.lastReadAt) return;

    await this.prisma.chatMember.update({
      where: { chatId_userId: { chatId, userId } },
      data: { lastReadAt: readUpTo },
    });
  }

  /** Edits one of the user's own messages. Deleted messages can't be edited. */
  async editMessage(
    chatId: number,
    messageId: number,
    userId: number,
    content: string,
  ): Promise<ChatMessageDto> {
    await this.findOwnMessage(chatId, messageId, userId);
    const message = await this.prisma.message.update({
      where: { id: messageId },
      data: { content, editedAt: new Date() },
      include: messageInclude,
    });
    return mapMessageToDTO(message);
  }

  /**
   * Deletes one of the user's own messages. The row stays, with its content
   * cleared, so history paging and the chat's order are unchanged.
   */
  async deleteMessage(
    chatId: number,
    messageId: number,
    userId: number,
  ): Promise<ChatMessageDto> {
    await this.findOwnMessage(chatId, messageId, userId);
    const message = await this.prisma.message.update({
      where: { id: messageId },
      data: { content: '', deletedAt: new Date() },
      include: messageInclude,
    });
    return mapMessageToDTO(message);
  }

  /**
   * Removes the user from a group chat and returns who is left. A group
   * whose last member leaves is deleted with its messages. Direct chats
   * can't be left.
   */
  async leaveChat(chatId: number, userId: number): Promise<number[]> {
    await this.assertMember(chatId, userId);
    const chat = await this.prisma.chat.findUniqueOrThrow({
      where: { id: chatId },
      select: { name: true },
    });
    if (chat.name === null) {
      throw new BadRequestException('Only group chats can be left');
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.chatMember.delete({
        where: { chatId_userId: { chatId, userId } },
      });
      const remaining = await tx.chatMember.findMany({
        where: { chatId },
        select: { userId: true },
      });
      if (remaining.length === 0) {
        await tx.chat.delete({ where: { id: chatId } });
      }
      return remaining.map((m) => m.userId);
    });
  }

  /** Unread messages across all of the user's chats, for the sidebar badge. */
  async getUnreadTotal(userId: number): Promise<UnreadTotalDto> {
    const [row] = await this.prisma.$queryRaw<{ total: bigint | number }[]>`
      SELECT COUNT(*) AS total
      FROM ChatMember cm
      JOIN Message m ON m.chatId = cm.chatId
      WHERE cm.userId = ${userId}
        AND m.createdAt > cm.lastReadAt
        AND m.deletedAt IS NULL
        AND (m.authorId IS NULL OR m.authorId <> ${userId})
    `;
    return { total: Number(row?.total ?? 0) };
  }

  /** Whether the user is in the chat, without throwing (for socket events). */
  async isMember(chatId: number, userId: number): Promise<boolean> {
    const count = await this.prisma.chatMember.count({
      where: { chatId, userId },
    });
    return count > 0;
  }

  async getMemberIds(chatId: number): Promise<number[]> {
    const members = await this.prisma.chatMember.findMany({
      where: { chatId },
      select: { userId: true },
    });
    return members.map((m) => m.userId);
  }

  /** IDs of everyone who shares at least one chat with the user. */
  async getContactIds(userId: number): Promise<number[]> {
    const members = await this.prisma.chatMember.findMany({
      where: {
        chat: { members: { some: { userId } } },
        userId: { not: userId },
      },
      select: { userId: true },
      distinct: ['userId'],
    });
    return members.map((m) => m.userId);
  }

  private async findOwnMessage(
    chatId: number,
    messageId: number,
    userId: number,
  ): Promise<void> {
    await this.assertMember(chatId, userId);
    const message = await this.prisma.message.findFirst({
      where: { id: messageId, chatId },
      select: { authorId: true, deletedAt: true },
    });
    if (!message || message.deletedAt) {
      throw new NotFoundException('Message not found');
    }
    if (message.authorId !== userId) {
      throw new ForbiddenException('You can only change your own messages');
    }
  }

  private async assertMember(
    chatId: number,
    userId: number,
  ): Promise<{ lastReadAt: Date }> {
    const member = await this.prisma.chatMember.findUnique({
      where: { chatId_userId: { chatId, userId } },
      select: { lastReadAt: true },
    });
    // Same response for "missing" and "not yours" so chat IDs can't be probed
    if (!member) throw new NotFoundException('Chat not found');
    return member;
  }

  /**
   * Unread counts for several chats in one query. Prisma's groupBy can't
   * compare each message with its own member's lastReadAt, so this is raw SQL.
   * Messages from deleted accounts (authorId NULL) count as unread too;
   * deleted messages don't.
   */
  private async countUnread(
    chatIds: number[],
    userId: number,
  ): Promise<Map<number, number>> {
    if (chatIds.length === 0) return new Map();
    const rows = await this.prisma.$queryRaw<
      { chatId: number; unread: bigint | number }[]
    >`
      SELECT m.chatId AS chatId, COUNT(*) AS unread
      FROM Message m
      JOIN ChatMember cm ON cm.chatId = m.chatId AND cm.userId = ${userId}
      WHERE m.chatId IN (${Prisma.join(chatIds)})
        AND m.createdAt > cm.lastReadAt
        AND m.deletedAt IS NULL
        AND (m.authorId IS NULL OR m.authorId <> ${userId})
      GROUP BY m.chatId
    `;
    return new Map(rows.map((row) => [Number(row.chatId), Number(row.unread)]));
  }

  private async toDTO(
    chat: ChatWithRelations,
    userId: number,
  ): Promise<ChatResponseDto> {
    const [unread, online] = await Promise.all([
      this.countUnread([chat.id], userId),
      this.presence.onlineUsers(chat.members.map((member) => member.userId)),
    ]);
    return mapChatToDTO(chat, userId, unread.get(chat.id) ?? 0, (id) =>
      online.has(id),
    );
  }
}
