import { ChatPresenceService } from './chat-presence.service';

describe('ChatPresenceService', () => {
  it('reports transitions only on the first connect and last disconnect', () => {
    const presence = new ChatPresenceService();

    expect(presence.connect(1)).toBe(true);
    expect(presence.connect(1)).toBe(false);
    expect(presence.isOnline(1)).toBe(true);

    expect(presence.disconnect(1)).toBe(false);
    expect(presence.isOnline(1)).toBe(true);
    expect(presence.disconnect(1)).toBe(true);
    expect(presence.isOnline(1)).toBe(false);
  });

  it('ignores disconnects for unknown users', () => {
    const presence = new ChatPresenceService();
    expect(presence.disconnect(5)).toBe(false);
  });
});
