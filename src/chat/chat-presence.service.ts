import { Injectable } from '@nestjs/common';

/**
 * Tracks which users have at least one open socket.
 *
 * Kept in memory, so it is only correct for a single backend instance.
 * Running several instances would need the Socket.IO Redis adapter and a
 * shared presence store.
 */
@Injectable()
export class ChatPresenceService {
  private readonly connections = new Map<number, number>();

  /** Registers a socket. Returns true when the user just came online. */
  connect(userId: number): boolean {
    const count = this.connections.get(userId) ?? 0;
    this.connections.set(userId, count + 1);
    return count === 0;
  }

  /** Unregisters a socket. Returns true when the user just went offline. */
  disconnect(userId: number): boolean {
    const count = this.connections.get(userId) ?? 0;
    if (count <= 1) {
      this.connections.delete(userId);
      return count === 1;
    }
    this.connections.set(userId, count - 1);
    return false;
  }

  isOnline(userId: number): boolean {
    return this.connections.has(userId);
  }
}
