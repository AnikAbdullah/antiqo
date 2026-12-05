import {
  BadGatewayException,
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import sharp from 'sharp';
import { coded } from '../common/errors/error-codes';
import { IMAGE_STORE } from './image-store';
import type { ImageStore, StoredImage } from './image-store';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);
const MAX_INPUT_PIXELS = 40_000_000;
const FULL_SIZE = 1600;
const THUMB_SIZE = 400;

export type { StoredImage } from './image-store';

// Decodes the upload with sharp, so the real format is checked from the
// file's bytes rather than its name or mime type. Re-encoding to WebP also
// drops EXIF/GPS data and anything hidden after the image data. The result
// goes to the configured ImageStore (Cloudinary or the local disk).
@Injectable()
export class ImageStorageService {
  private readonly logger = new Logger('Images');

  constructor(@Inject(IMAGE_STORE) private readonly images: ImageStore) {}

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

    let full: Buffer;
    let thumbnail: Buffer;
    try {
      [full, thumbnail] = await Promise.all([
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
    } catch {
      throw new BadRequestException(
        coded('IMAGE_INVALID', 'The image could not be processed.'),
      );
    }

    try {
      return await this.images.save(randomUUID(), full, thumbnail);
    } catch (error) {
      this.logger.error(
        `Storing an image on ${this.images.name} failed: ${(error as Error).message}`,
      );
      throw new BadGatewayException(
        coded(
          'IMAGE_UPLOAD_FAILED',
          'The image could not be saved right now. Please try again.',
        ),
      );
    }
  }

  remove(addresses: (string | null)[]) {
    return this.images.remove(addresses);
  }
}
