import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/common/prisma/prisma.service';
import { ChatPresenceService } from './chat-presence.service';
import { CreateChatDto } from './dto/create-chat.dto';
import { ChatResponseDto } from './dto/chat-response.dto';
import { MessagePageDto, MessageResponseDto } from './dto/message-response.dto';
import {
  ChatWithRelations,
  chatInclude,
  mapChatToDTO,
  mapMessageToDTO,
  messageInclude,
} from './chat.util';

const DEFAULT_MESSAGE_LIMIT = 30;

@Injectable()
export class ChatService {
  constructor(
    private prisma: PrismaService,
    private presence: ChatPresenceService,
  ) {}

  async getChats(userId: number): Promise<ChatResponseDto[]> {
    const chats = await this.prisma.chat.findMany({
      where: { members: { some: { userId } } },
      include: chatInclude,
      orderBy: { updatedAt: 'desc' },
    });

    return Promise.all(chats.map((chat) => this.toDTO(chat, userId)));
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
  ): Promise<MessageResponseDto> {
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

  async markRead(chatId: number, userId: number): Promise<void> {
    await this.assertMember(chatId, userId);
    await this.prisma.chatMember.update({
      where: { chatId_userId: { chatId, userId } },
      data: { lastReadAt: new Date() },
    });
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

  private async assertMember(chatId: number, userId: number): Promise<void> {
    const member = await this.prisma.chatMember.findUnique({
      where: { chatId_userId: { chatId, userId } },
      select: { userId: true },
    });
    // Same response for "missing" and "not yours" so chat IDs can't be probed
    if (!member) throw new NotFoundException('Chat not found');
  }

  private async toDTO(
    chat: ChatWithRelations,
    userId: number,
  ): Promise<ChatResponseDto> {
    const me = chat.members.find((m) => m.userId === userId);
    const unreadCount = await this.prisma.message.count({
      where: {
        chatId: chat.id,
        createdAt: { gt: me?.lastReadAt ?? new Date(0) },
        NOT: { authorId: userId },
      },
    });

    return mapChatToDTO(chat, userId, unreadCount, (id) =>
      this.presence.isOnline(id),
    );
  }
}
