export const WEBHOOK_EVENTS = [
  'article.published',
  'article.updated',
  'article.deleted',
  'snippet.published',
  'snippet.updated',
  'snippet.deleted',
] as const;

export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

/** Sent only by "Send test event"; it cannot be subscribed to. */
export const WEBHOOK_PING_EVENT = 'ping';
