import { ConfigService } from '@nestjs/config';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detectImageType } from './image-type';
import { LocalStorageDriver } from './local-storage.driver';
import { StorageService } from './storage.service';

const config = (values: Record<string, string>) =>
  ({ get: (key: string) => values[key] }) as unknown as ConfigService;

const readAll = async (stream: NodeJS.ReadableStream) => {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
};

describe('detectImageType', () => {
  it('recognizes PNG, JPEG and WebP by their bytes', () => {
    expect(
      detectImageType(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      ),
    ).toBe('image/png');
    expect(detectImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe(
      'image/jpeg',
    );
    expect(detectImageType(Buffer.from('RIFF\0\0\0\0WEBPVP8 '))).toBe(
      'image/webp',
    );
  });

  it('refuses SVG and other files', () => {
    expect(detectImageType(Buffer.from('<svg></svg>'))).toBeNull();
    expect(detectImageType(Buffer.from('GIF89a'))).toBeNull();
  });
});

describe('StorageService with the local driver', () => {
  let dir: string;
  let storage: StorageService;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'dc-storage-'));
    storage = new StorageService(config({ UPLOAD_DIR: dir }));
  });

  afterEach(() => rm(dir, { recursive: true, force: true }));

  it('saves, reads and deletes an image', async () => {
    const key = await storage.saveImage(
      'covers',
      Buffer.from('image'),
      'image/png',
    );
    expect(key).toMatch(/^covers\/[0-9a-f-]{36}\.png$/);

    const file = await storage.get(key);
    expect(file?.contentType).toBe('image/png');
    expect((await readAll(file!.body)).toString()).toBe('image');

    await storage.remove(key);
    expect(await storage.get(key)).toBeNull();
  });

  it('ignores keys it did not create', async () => {
    expect(await storage.get('../../etc/passwd')).toBeNull();
    expect(await storage.get('covers/not-a-uuid.png')).toBeNull();
  });

  it('serves files from the API unless a public address is set', () => {
    expect(storage.urlFor('covers/a.png')).toBe('/v1/files/covers/a.png');
    const s3 = new StorageService(
      config({ S3_PUBLIC_URL: 'https://cdn.example.com/' }),
      new LocalStorageDriver(dir),
    );
    expect(s3.urlFor('covers/a.png')).toBe(
      'https://cdn.example.com/covers/a.png',
    );
  });
});

describe('LocalStorageDriver', () => {
  it('refuses keys outside its folder', async () => {
    const driver = new LocalStorageDriver('/tmp/dc-root');
    await expect(driver.get('../outside')).rejects.toThrow(
      'Invalid storage key',
    );
  });
});
