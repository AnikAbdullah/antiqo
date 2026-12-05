import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { mkdirSync } from 'fs';
import { unlink, writeFile } from 'fs/promises';
import { basename, join } from 'path';
import sharp from 'sharp';
import { coded } from '../common/errors/error-codes';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const UPLOAD_DIR = join(process.cwd(), 'uploads', 'products');
const PUBLIC_PREFIX = '/uploads/products';
const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);
const MAX_INPUT_PIXELS = 40_000_000;
const FULL_SIZE = 1600;
const THUMB_SIZE = 400;

export interface StoredImage {
  path: string;
  thumbnailPath: string;
}

// Decodes the upload with sharp, so the real format is checked from the
// file's bytes rather than its name or mime type. Re-encoding to WebP also
// drops EXIF/GPS data and anything hidden after the image data.
@Injectable()
export class ImageStorageService {
  constructor() {
    mkdirSync(UPLOAD_DIR, { recursive: true });
  }

  async store(buffer: Buffer): Promise<StoredImage> {
    const source = sharp(buffer, {
      limitInputPixels: MAX_INPUT_PIXELS,
      failOn: 'error',
    });

    let format: string | undefined;
    try {
      format = (await source.metadata()).format;
    } catch {
      throw new BadRequestException(
        coded('IMAGE_INVALID', 'The file is not a valid image.'),
      );
    }
    if (!format || !ALLOWED_FORMATS.has(format)) {
      throw new BadRequestException(
        coded('IMAGE_INVALID', 'Only JPEG, PNG and WebP images are allowed.'),
      );
    }

    const name = randomUUID();
    const fullName = `${name}.webp`;
    const thumbName = `${name}-thumb.webp`;
    try {
      const [full, thumb] = await Promise.all([
        source
          .clone()
          .rotate()
          .resize(FULL_SIZE, FULL_SIZE, {
            fit: 'inside',
            withoutEnlargement: true,
          })
          .webp({ quality: 82 })
          .toBuffer(),
        source
          .clone()
          .rotate()
          .resize(THUMB_SIZE, THUMB_SIZE, { fit: 'cover' })
          .webp({ quality: 75 })
          .toBuffer(),
      ]);
      await writeFile(join(UPLOAD_DIR, fullName), full);
      await writeFile(join(UPLOAD_DIR, thumbName), thumb);
    } catch {
      await this.remove([
        `${PUBLIC_PREFIX}/${fullName}`,
        `${PUBLIC_PREFIX}/${thumbName}`,
      ]);
      throw new BadRequestException(
        coded('IMAGE_INVALID', 'The image could not be processed.'),
      );
    }

    return {
      path: `${PUBLIC_PREFIX}/${fullName}`,
      thumbnailPath: `${PUBLIC_PREFIX}/${thumbName}`,
    };
  }

  async remove(publicPaths: (string | null)[]) {
    await Promise.all(
      publicPaths
        .filter((p): p is string => !!p && p.startsWith(`${PUBLIC_PREFIX}/`))
        .map((p) =>
          unlink(join(UPLOAD_DIR, basename(p))).catch(() => undefined),
        ),
    );
  }
}
