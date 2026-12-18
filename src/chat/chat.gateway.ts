import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { ChatPresenceService } from './chat-presence.service';
import { ChatService } from './chat.service';
import {
  ChatEvents,
  MemberLeft,
  PresenceUpdate,
  TypingEvent,
  userRoom,
} from './chat.events';
import { ChatMessageDto } from './dto/chat-message.dto';

interface ChatSocketData {
  userId?: number;
}

type ChatSocket = Socket<any, any, any, ChatSocketData>;

/**
 * Pushes chat activity to connected clients. Messages are still sent through
 * REST (POST /chat/:id/messages); this gateway only fans them out.
 *
 * Every socket joins a personal room (`user:<id>`), and events are emitted to
 * the rooms of the chat's members. That way a user added to a new chat gets
 * its messages without having to join anything.
 */
@WebSocketGateway({ namespace: 'chat' })
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(ChatGateway.name);

  @WebSocketServer()
  server: Server;

  constructor(
    private jwtService: JwtService,
    private chatService: ChatService,
    private presence: ChatPresenceService,
  ) {}

  async handleConnection(client: ChatSocket): Promise<void> {
    const userId = this.authenticate(client);
    if (!userId) {
      client.disconnect(true);
      return;
    }

    client.data.userId = userId;
    await client.join(userRoom(userId));

    if (await this.presence.connect(userId)) {
      await this.broadcastPresence(userId, true);
    }
  }

  async handleDisconnect(client: ChatSocket): Promise<void> {
    const userId = client.data.userId;
    if (!userId) return;

    if (await this.presence.disconnect(userId)) {
      await this.broadcastPresence(userId, false);
    }
  }

  emitMessage(memberIds: number[], message: ChatMessageDto): void {
    this.toUsers(memberIds).emit(ChatEvents.MessageNew, message);
  }

  emitMessageUpdated(memberIds: number[], message: ChatMessageDto): void {
    this.toUsers(memberIds).emit(ChatEvents.MessageUpdated, message);
  }

  /** Tells the remaining members, and the leaver's other tabs, who left. */
  emitMemberLeft(remainingIds: number[], chatId: number, userId: number): void {
    const event: MemberLeft = { chatId, userId };
    this.toUsers([...remainingIds, userId]).emit(ChatEvents.MemberLeft, event);
  }

  /**
   * Relays "is typing" to the chat's other members. Nothing is stored, and a
   * client that isn't in the chat is ignored.
   */
  @SubscribeMessage(ChatEvents.Typing)
  async handleTyping(
    @ConnectedSocket() client: ChatSocket,
    @MessageBody() body: unknown,
  ): Promise<void> {
    const userId = client.data.userId;
    const chatId = (body as { chatId?: unknown } | null)?.chatId;
    if (!userId || typeof chatId !== 'number' || !Number.isInteger(chatId)) {
      return;
    }
    if (!(await this.chatService.isMember(chatId, userId))) return;

    const memberIds = await this.chatService.getMemberIds(chatId);
    const others = memberIds.filter((id) => id !== userId);
    if (others.length === 0) return;
    const event: TypingEvent = { chatId, userId };
    this.toUsers(others).emit(ChatEvents.Typing, event);
  }

  emitChatCreated(memberIds: number[], chatId: number): void {
    this.toUsers(memberIds).emit(ChatEvents.ChatNew, { chatId });
  }

  private toUsers(userIds: number[]) {
    return this.server.to(userIds.map(userRoom));
  }

  private async broadcastPresence(
    userId: number,
    online: boolean,
  ): Promise<void> {
    const contactIds = await this.chatService.getContactIds(userId);
    if (contactIds.length === 0) return;
    const update: PresenceUpdate = { userId, online };
    this.toUsers(contactIds).emit(ChatEvents.PresenceUpdate, update);
  }

  private authenticate(client: ChatSocket): number | null {
    const auth = client.handshake.auth as { token?: unknown } | undefined;
    const token = typeof auth?.token === 'string' ? auth.token : undefined;
    if (!token) return null;

    try {
      const payload = this.jwtService.verify<{ sub: number }>(token);
      return payload.sub;
    } catch {
      this.logger.warn('Rejected chat socket with an invalid token');
      return null;
    }
  }
}
