import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { LocalStorageDriver } from './local-storage.driver';
import { S3StorageDriver } from './s3-storage.driver';
import { StorageDriver, StoredObject } from './storage.types';
import { UPLOAD_IMAGE_TYPES, UploadImageType } from './image-type';

/** Folders uploads are sorted into; also the first part of each key */
export type StorageFolder = 'covers';
export const STORAGE_FOLDERS: readonly StorageFolder[] = ['covers'];

/** A stored key: folder, a random id and the extension */
const KEY_PATTERN = /^[a-z]+\/[0-9a-f-]{36}\.(png|jpg|webp)$/;

/**
 * Saves uploaded files in object storage and tells clients where to load them.
 *
 * STORAGE_DRIVER=s3 uses S3_BUCKET (plus S3_REGION, S3_ENDPOINT,
 * S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_FORCE_PATH_STYLE for MinIO).
 * Anything else stores files under UPLOAD_DIR (default ./uploads).
 * With S3_PUBLIC_URL set, clients load files straight from the bucket or CDN;
 * otherwise this API streams them from GET /v1/files/:folder/:name.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly driver: StorageDriver;
  private readonly publicBaseUrl?: string;

  constructor(config: ConfigService, driver?: StorageDriver) {
    this.publicBaseUrl = config
      .get<string>('S3_PUBLIC_URL')
      ?.replace(/\/+$/, '');
    this.driver = driver ?? StorageService.driverFromConfig(config);
  }

  private static driverFromConfig(config: ConfigService): StorageDriver {
    if (config.get<string>('STORAGE_DRIVER') === 's3') {
      const bucket = config.get<string>('S3_BUCKET');
      if (!bucket) {
        throw new Error('STORAGE_DRIVER=s3 needs S3_BUCKET');
      }
      const accessKeyId = config.get<string>('S3_ACCESS_KEY_ID');
      const secretAccessKey = config.get<string>('S3_SECRET_ACCESS_KEY');
      return S3StorageDriver.create(bucket, {
        region: config.get<string>('S3_REGION') ?? 'us-east-1',
        endpoint: config.get<string>('S3_ENDPOINT') || undefined,
        forcePathStyle: config.get<string>('S3_FORCE_PATH_STYLE') === 'true',
        ...(accessKeyId &&
          secretAccessKey && {
            credentials: { accessKeyId, secretAccessKey },
          }),
      });
    }
    return new LocalStorageDriver(
      config.get<string>('UPLOAD_DIR') ?? './uploads',
    );
  }

  /** True when a key has the shape this service creates */
  static isValidKey(key: string): boolean {
    return KEY_PATTERN.test(key);
  }

  /** Saves an image under a new random key and returns the key */
  async saveImage(
    folder: StorageFolder,
    data: Buffer,
    type: UploadImageType,
  ): Promise<string> {
    const key = `${folder}/${randomUUID()}.${UPLOAD_IMAGE_TYPES[type]}`;
    await this.driver.put(key, data, type);
    return key;
  }

  get(key: string): Promise<StoredObject | null> {
    if (!StorageService.isValidKey(key)) return Promise.resolve(null);
    return this.driver.get(key);
  }

  /**
   * Removes a file. Failures are logged, not thrown: a leftover file costs
   * a little space, while a failed request would lose the user's change.
   */
  async remove(key: string | null | undefined): Promise<void> {
    if (!key) return;
    try {
      await this.driver.delete(key);
    } catch (error) {
      this.logger.warn(`Could not delete ${key}: ${String(error)}`);
    }
  }

  /**
   * Where a client loads the file: the bucket's public address when there is
   * one, otherwise a path on this API (relative to the API's origin).
   */
  urlFor(key: string): string {
    return this.publicBaseUrl
      ? `${this.publicBaseUrl}/${key}`
      : `/v1/files/${key}`;
  }
}
