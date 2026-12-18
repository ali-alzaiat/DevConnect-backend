import { BlockList, isIP } from 'node:net';
import { lookup as dnsLookup, type LookupAddress } from 'node:dns';

/**
 * Addresses a webhook must never reach: loopback, private networks, link-local
 * (including cloud metadata at 169.254.169.254), CGNAT and other reserved
 * ranges. This stops webhooks being used to probe the server's own network.
 */
const blocked = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  blocked.addSubnet(net, prefix, 'ipv4');
}
for (const [net, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const) {
  blocked.addSubnet(net, prefix, 'ipv6');
}

export function isBlockedAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 0) return true;
  if (family === 6) {
    // IPv4-mapped IPv6 (::ffff:10.0.0.1) is checked as the IPv4 address
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
    if (mapped) return blocked.check(mapped[1], 'ipv4');
    return blocked.check(address, 'ipv6');
  }
  return blocked.check(address, 'ipv4');
}

export interface WebhookUrlPolicy {
  /** Allow http:// as well as https:// (local development only). */
  allowInsecure: boolean;
  /** Allow private and loopback addresses (local development only). */
  allowPrivate: boolean;
}

/** Returns why a URL may not be used as a webhook target, or null if fine. */
export function validateWebhookUrl(
  value: string,
  policy: WebhookUrlPolicy,
): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return 'Webhook URL is not a valid URL';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return 'Webhook URL must use https';
  }
  if (url.protocol === 'http:' && !policy.allowInsecure) {
    return 'Webhook URL must use https';
  }
  if (url.username || url.password) {
    return 'Webhook URL must not contain a username or password';
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!policy.allowPrivate) {
    if (host === 'localhost' || host.endsWith('.localhost')) {
      return 'Webhook URL must not point to a private address';
    }
    if (isIP(host) && isBlockedAddress(host)) {
      return 'Webhook URL must not point to a private address';
    }
  }
  return null;
}

type LookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number,
) => void;

/**
 * dns.lookup replacement for http(s).request that refuses private addresses.
 * Checking the address the socket actually connects to (rather than resolving
 * the name once up front) also defeats DNS rebinding.
 */
export function createSafeLookup(allowPrivate: boolean) {
  return (
    hostname: string,
    options: { all?: boolean; family?: number },
    callback: LookupCallback,
  ) => {
    dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
      if (err) return callback(err, []);
      const list = addresses;
      if (!allowPrivate) {
        const bad = list.find((a) => isBlockedAddress(a.address));
        if (bad) {
          const error: NodeJS.ErrnoException = new Error(
            `Blocked private address ${bad.address}`,
          );
          error.code = 'EBLOCKED';
          return callback(error, []);
        }
      }
      if (options.all) return callback(null, list);
      const first = list[0];
      if (!first) return callback(new Error('No address found'), []);
      return callback(null, first.address, first.family);
    });
  };
}
