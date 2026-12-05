import { mkdirSync } from 'fs';
import { unlink, writeFile } from 'fs/promises';
import { basename, join } from 'path';

// Where processed product images end up. ImageStorageService checks and
// re-encodes an upload; an ImageStore only keeps the result and hands back
// the addresses clients load it from.
export interface StoredImage {
  // Either a path on this API (/uploads/…) or a full https:// URL.
  path: string;
  thumbnailPath: string;
}

export interface ImageStore {
  readonly name: string;
  // `name` is a fresh UUID; `full` and `thumbnail` are WebP.
  save(name: string, full: Buffer, thumbnail: Buffer): Promise<StoredImage>;
  // Deletes what save() returned; addresses it does not own are ignored.
  remove(addresses: (string | null)[]): Promise<void>;
}

export const IMAGE_STORE = Symbol('IMAGE_STORE');

const UPLOAD_DIR = join(process.cwd(), 'uploads', 'products');
export const LOCAL_PREFIX = '/uploads/products';

// Files under ./uploads, served by the API at /uploads. Used when no image
// service is configured, and by the tests.
export class LocalImageStore implements ImageStore {
  readonly name = 'local disk';

  constructor(private readonly dir = UPLOAD_DIR) {
    mkdirSync(dir, { recursive: true });
  }

  async save(name: string, full: Buffer, thumbnail: Buffer) {
    const fullName = `${name}.webp`;
    const thumbName = `${name}-thumb.webp`;
    try {
      await writeFile(join(this.dir, fullName), full);
      await writeFile(join(this.dir, thumbName), thumbnail);
    } catch (error) {
      await this.remove([
        `${LOCAL_PREFIX}/${fullName}`,
        `${LOCAL_PREFIX}/${thumbName}`,
      ]);
      throw error;
    }
    return {
      path: `${LOCAL_PREFIX}/${fullName}`,
      thumbnailPath: `${LOCAL_PREFIX}/${thumbName}`,
    };
  }

  async remove(addresses: (string | null)[]) {
    await Promise.all(
      addresses
        .filter((p): p is string => !!p && p.startsWith(`${LOCAL_PREFIX}/`))
        .map((p) => unlink(join(this.dir, basename(p))).catch(() => undefined)),
    );
  }
}
