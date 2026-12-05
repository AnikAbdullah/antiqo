import { existsSync, mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import sharp from 'sharp';
import { refusal } from '../../test/unit/errors';
import { CloudinaryImageStore } from './cloudinary-image-store';
import { createImageStore } from './create-image-store';
import { ImageStore, LocalImageStore } from './image-store';
import { ImageStorageService } from './image-storage.service';

const ID = '6f1c2d3e-4b5a-4c6d-8e7f-0a1b2c3d4e5f';
const settings = {
  cloudName: 'demo-cloud',
  apiKey: 'key',
  apiSecret: 'secret',
  folder: 'antiqo',
};

function fakeSdk() {
  const uploads: { options: Record<string, unknown>; bytes: number }[] = [];
  return {
    uploads,
    config: jest.fn(),
    url: jest.fn(
      (id: string) =>
        `https://res.cloudinary.com/demo-cloud/image/upload/c_fill,g_auto,h_400,w_400/f_auto,q_auto/${id}`,
    ),
    uploader: {
      upload_stream: jest.fn(
        (
          options: Record<string, unknown>,
          done: (error?: unknown, result?: unknown) => void,
        ) => ({
          end: (buffer: Buffer) => {
            uploads.push({ options, bytes: buffer.length });
            const id = `${String(options.folder)}/${String(options.public_id)}`;
            done(undefined, {
              public_id: id,
              secure_url: `https://res.cloudinary.com/demo-cloud/image/upload/v1700000000/${id}.webp`,
            });
          },
        }),
      ),
      destroy: jest.fn(() => Promise.resolve({ result: 'ok' })),
    },
  };
}

describe('CloudinaryImageStore', () => {
  it('uploads the full image once and derives the thumbnail URL', async () => {
    const sdk = fakeSdk();
    const store: ImageStore = new CloudinaryImageStore(settings, sdk as never);
    const saved = await store.save(ID, Buffer.from('full'), Buffer.from('t'));
    expect(sdk.config).toHaveBeenCalledWith(
      expect.objectContaining({ cloud_name: 'demo-cloud', secure: true }),
    );
    expect(sdk.uploads).toEqual([
      {
        options: expect.objectContaining({
          folder: 'antiqo/products',
          public_id: ID,
          overwrite: false,
        }) as Record<string, unknown>,
        bytes: 4,
      },
    ]);
    expect(saved.path).toBe(
      `https://res.cloudinary.com/demo-cloud/image/upload/v1700000000/antiqo/products/${ID}.webp`,
    );
    expect(saved.thumbnailPath).toContain(`/antiqo/products/${ID}`);
  });

  it('deletes its own image once, whichever addresses are given', async () => {
    const sdk = fakeSdk();
    const store: ImageStore = new CloudinaryImageStore(settings, sdk as never);
    const saved = await store.save(ID, Buffer.from('full'), Buffer.from('t'));
    await store.remove([saved.path, saved.thumbnailPath, null]);
    expect(sdk.uploader.destroy).toHaveBeenCalledTimes(1);
    expect(sdk.uploader.destroy).toHaveBeenCalledWith(`antiqo/products/${ID}`, {
      invalidate: true,
    });
  });

  it('leaves alone anything it did not upload', async () => {
    const sdk = fakeSdk();
    const store: ImageStore = new CloudinaryImageStore(settings, sdk as never);
    await store.remove([
      `/uploads/products/${ID}.webp`,
      `https://res.cloudinary.com/other-cloud/image/upload/antiqo/products/${ID}.webp`,
      `https://res.cloudinary.com/demo-cloud/image/upload/someone-else/${ID}.webp`,
      `https://evil.example/demo-cloud/image/upload/antiqo/products/${ID}.webp`,
      'not a url',
    ]);
    expect(sdk.uploader.destroy).not.toHaveBeenCalled();
  });
});

describe('LocalImageStore', () => {
  let dir: string;
  beforeEach(() => (dir = mkdtempSync(join(tmpdir(), 'antiqo-images-'))));
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('writes both files and removes only its own', async () => {
    const store = new LocalImageStore(dir);
    const saved = await store.save(ID, Buffer.from('a'), Buffer.from('b'));
    expect(saved).toEqual({
      path: `/uploads/products/${ID}.webp`,
      thumbnailPath: `/uploads/products/${ID}-thumb.webp`,
    });
    expect(existsSync(join(dir, `${ID}.webp`))).toBe(true);
    await store.remove(['/etc/passwd', `/uploads/products/../../${ID}.webp`]);
    expect(existsSync(join(dir, `${ID}.webp`))).toBe(false);
    await store.remove([saved.thumbnailPath]);
    expect(existsSync(join(dir, `${ID}-thumb.webp`))).toBe(false);
  });
});

describe('createImageStore', () => {
  it('uses Cloudinary only when all three settings are present', () => {
    const env = (values: Record<string, string>) => (key: string) =>
      values[key];
    expect(
      createImageStore(
        env({
          CLOUDINARY_CLOUD_NAME: 'c',
          CLOUDINARY_API_KEY: 'k',
          CLOUDINARY_API_SECRET: 's',
        }),
      ).name,
    ).toBe('Cloudinary');
    expect(
      createImageStore(
        env({ CLOUDINARY_CLOUD_NAME: 'c', CLOUDINARY_API_KEY: 'k' }),
      ).name,
    ).toBe('local disk');
  });
});

describe('ImageStorageService', () => {
  const png = () =>
    sharp({
      create: { width: 20, height: 10, channels: 3, background: '#a52' },
    })
      .png()
      .toBuffer();

  it('sends re-encoded WebP to the store', async () => {
    const save = jest.fn(() =>
      Promise.resolve({ path: 'p', thumbnailPath: 't' }),
    );
    const service = new ImageStorageService({
      name: 'test',
      save,
      remove: jest.fn(),
    });
    await service.store(await png());
    const [, full, thumbnail] = save.mock.calls[0] as unknown as [
      string,
      Buffer,
      Buffer,
    ];
    expect((await sharp(full).metadata()).format).toBe('webp');
    expect((await sharp(thumbnail).metadata()).format).toBe('webp');
  });

  it('refuses a file that is not an image', async () => {
    const service = new ImageStorageService({} as ImageStore);
    await expect(
      refusal(service.store(Buffer.from('<?php echo 1;'))),
    ).resolves.toBe('400 IMAGE_INVALID');
  });

  it('answers 502 when the image service fails', async () => {
    const service = new ImageStorageService({
      name: 'test',
      save: () => Promise.reject(new Error('timeout')),
      remove: jest.fn(),
    });
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(refusal(service.store(await png()))).resolves.toBe(
      '502 IMAGE_UPLOAD_FAILED',
    );
  });
});
