import { isBlockedAddress, validateWebhookUrl } from './webhook-url';

describe('webhook URL rules', () => {
  const strict = { allowInsecure: false, allowPrivate: false };

  it('accepts public https URLs', () => {
    expect(
      validateWebhookUrl('https://hooks.example.com/x', strict),
    ).toBeNull();
  });

  it.each([
    ['not a url', 'Webhook URL is not a valid URL'],
    ['ftp://example.com', 'Webhook URL must use https'],
    ['http://example.com', 'Webhook URL must use https'],
    [
      'https://user:pw@example.com',
      'Webhook URL must not contain a username or password',
    ],
    ['https://localhost/x', 'Webhook URL must not point to a private address'],
    ['https://127.0.0.1/x', 'Webhook URL must not point to a private address'],
    [
      'https://169.254.169.254/latest',
      'Webhook URL must not point to a private address',
    ],
    ['https://[::1]/x', 'Webhook URL must not point to a private address'],
  ])('rejects %s', (url, reason) => {
    expect(validateWebhookUrl(url, strict)).toBe(reason);
  });

  it('allows http and private hosts when configured for local development', () => {
    expect(
      validateWebhookUrl('http://localhost:4000/hook', {
        allowInsecure: true,
        allowPrivate: true,
      }),
    ).toBeNull();
  });

  it('classifies addresses', () => {
    expect(isBlockedAddress('10.1.2.3')).toBe(true);
    expect(isBlockedAddress('192.168.0.1')).toBe(true);
    expect(isBlockedAddress('::ffff:127.0.0.1')).toBe(true);
    expect(isBlockedAddress('fd00::1')).toBe(true);
    expect(isBlockedAddress('8.8.8.8')).toBe(false);
    expect(isBlockedAddress('2606:4700::1111')).toBe(false);
  });
});
