/**
 * Socket.IO events on the `/chat` namespace.
 * Clients connect with `auth: { token: <JWT access token> }`.
 * Server-to-client payloads reuse the REST DTOs so the frontend can use the
 * Orval-generated types for them.
 */
export const ChatEvents = {
  /** A message was sent in a chat the user belongs to. Payload: ChatMessageDto */
  MessageNew: 'message:new',
  /** A message was edited or deleted. Payload: ChatMessageDto */
  MessageUpdated: 'message:updated',
  /** Someone left a group chat. Sent to the remaining members and to the
   * leaver's other tabs. Payload: MemberLeft */
  MemberLeft: 'chat:member-left',
  /** A member is typing. Client to server: { chatId }. Server to the other
   * members: TypingEvent. Clients send it at most every few seconds. */
  Typing: 'typing',
  /** The user was added to a new chat. Payload: { chatId: number } */
  ChatNew: 'chat:new',
  /** A contact came online or went offline. Payload: PresenceUpdate */
  PresenceUpdate: 'presence:update',
} as const;

export interface PresenceUpdate {
  userId: number;
  online: boolean;
}

export interface MemberLeft {
  chatId: number;
  userId: number;
}

export interface TypingEvent {
  chatId: number;
  userId: number;
}

export const userRoom = (userId: number) => `user:${userId}`;
