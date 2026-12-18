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

/**
 * Minimum gap between two typing events from one socket for the same chat.
 * The web client sends at most one every 3s; anything faster is dropped
 * before it costs database lookups.
 */
export const TYPING_THROTTLE_MS = 2_000;

interface ChatSocketData {
  userId?: number;
  /** Last relayed typing event per chat id (epoch ms). */
  lastTypingAt?: Map<number, number>;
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
   * client that isn't in the chat is ignored. Each socket may send one event
   * per chat every TYPING_THROTTLE_MS; extra events are dropped silently.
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
    if (this.isTypingThrottled(client, chatId)) return;
    if (!(await this.chatService.isMember(chatId, userId))) return;

    const memberIds = await this.chatService.getMemberIds(chatId);
    const others = memberIds.filter((id) => id !== userId);
    if (others.length === 0) return;
    const event: TypingEvent = { chatId, userId };
    this.toUsers(others).emit(ChatEvents.Typing, event);
  }

  /** Records this event and says whether it came too soon after the last. */
  private isTypingThrottled(client: ChatSocket, chatId: number): boolean {
    const now = Date.now();
    const seen = (client.data.lastTypingAt ??= new Map<number, number>());
    const last = seen.get(chatId);
    if (last !== undefined && now - last < TYPING_THROTTLE_MS) return true;
    seen.set(chatId, now);
    return false;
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
