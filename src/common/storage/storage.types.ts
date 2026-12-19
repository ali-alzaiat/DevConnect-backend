import { Readable } from 'node:stream';

/** A stored file read back for streaming */
export interface StoredObject {
  body: Readable;
  contentType: string;
  size?: number;
}

/**
 * Where uploaded files live. The local driver writes to disk for development;
 * the S3 driver talks to any S3-compatible bucket (AWS S3, Cloudflare R2,
 * MinIO, DigitalOcean Spaces).
 */
export interface StorageDriver {
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  /** Resolves null when the key does not exist */
  get(key: string): Promise<StoredObject | null>;
  /** Does nothing when the key does not exist */
  delete(key: string): Promise<void>;
}
