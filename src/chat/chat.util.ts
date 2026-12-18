import { Prisma } from '@prisma/client';
import { ChatResponseDto } from './dto/chat-response.dto';
import { ChatMessageDto } from './dto/chat-message.dto';

export const userSelect = { id: true, name: true } satisfies Prisma.UserSelect;

export const messageInclude = {
  author: { select: userSelect },
} satisfies Prisma.MessageInclude;

export const chatInclude = {
  members: { include: { user: { select: userSelect } } },
  messages: {
    orderBy: { id: 'desc' },
    take: 1,
    include: messageInclude,
  },
} satisfies Prisma.ChatInclude;

export type MessageWithAuthor = Prisma.MessageGetPayload<{
  include: typeof messageInclude;
}>;

export type ChatWithRelations = Prisma.ChatGetPayload<{
  include: typeof chatInclude;
}>;

export function mapMessageToDTO(message: MessageWithAuthor): ChatMessageDto {
  return {
    id: message.id,
    chatId: message.chatId,
    content: message.deletedAt ? '' : message.content,
    createdAt: message.createdAt,
    editedAt: message.editedAt,
    deleted: message.deletedAt !== null,
    author: message.author
      ? { id: message.author.id, name: message.author.name }
      : null,
  };
}

export function mapChatToDTO(
  chat: ChatWithRelations,
  currentUserId: number,
  unreadCount: number,
  isOnline: (userId: number) => boolean,
): ChatResponseDto {
  const others = chat.members
    .filter((member) => member.userId !== currentUserId)
    .map((member) => ({
      id: member.user.id,
      name: member.user.name,
      online: isOnline(member.user.id),
    }));

  const isGroup = chat.name !== null;
  // A direct chat is shown under the other person's name
  const name = chat.name ?? others[0]?.name ?? 'Just you';

  return {
    id: chat.id,
    name,
    isGroup,
    members: others,
    lastMessage: chat.messages[0] ? mapMessageToDTO(chat.messages[0]) : null,
    unreadCount,
    createdAt: chat.createdAt,
    updatedAt: chat.updatedAt,
  };
}

export interface ChatCursor {
  updatedAt: Date;
  id: number;
}

/** Opaque cursor for the chat list, which is ordered by (updatedAt, id) descending. */
export function encodeChatCursor(cursor: ChatCursor): string {
  return Buffer.from(
    `${cursor.updatedAt.toISOString()}|${cursor.id}`,
    'utf8',
  ).toString('base64url');
}

/** Returns null when the cursor is not one this API produced. */
export function decodeChatCursor(raw: string): ChatCursor | null {
  const [iso, id] = Buffer.from(raw, 'base64url').toString('utf8').split('|');
  const updatedAt = new Date(iso);
  const chatId = Number(id);
  if (Number.isNaN(updatedAt.getTime()) || !Number.isInteger(chatId)) {
    return null;
  }
  return { updatedAt, id: chatId };
}
