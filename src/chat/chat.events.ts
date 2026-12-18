/**
 * Socket.IO events on the `/chat` namespace.
 * Clients connect with `auth: { token: <JWT access token> }`.
 * Server-to-client payloads reuse the REST DTOs so the frontend can use the
 * Orval-generated types for them.
 */
export const ChatEvents = {
  /** A message was sent in a chat the user belongs to. Payload: MessageResponseDto */
  MessageNew: 'message:new',
  /** The user was added to a new chat. Payload: { chatId: number } */
  ChatNew: 'chat:new',
  /** A contact came online or went offline. Payload: PresenceUpdate */
  PresenceUpdate: 'presence:update',
} as const;

export interface PresenceUpdate {
  userId: number;
  online: boolean;
}

export const userRoom = (userId: number) => `user:${userId}`;
