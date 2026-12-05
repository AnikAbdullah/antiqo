import { v2 as cloudinarySdk, UploadApiResponse } from 'cloudinary';
import { ImageStore, StoredImage } from './image-store';

export interface CloudinarySettings {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  // Top folder in the Cloudinary media library (default "antiqo").
  folder: string;
}

const UPLOAD_TIMEOUT_MS = 20_000;
// Square crop centred on the interesting part, in the browser's best format.
const THUMBNAIL = [
  { width: 400, height: 400, crop: 'fill', gravity: 'auto' },
  { fetch_format: 'auto', quality: 'auto' },
];

type Sdk = Pick<typeof cloudinarySdk, 'config' | 'url'> & {
  uploader: Pick<typeof cloudinarySdk.uploader, 'upload_stream' | 'destroy'>;
};

// Product images on Cloudinary, delivered from its CDN. Only the full image
// is uploaded; the thumbnail is a Cloudinary transformation of it, made on
// first request and cached.
export class CloudinaryImageStore implements ImageStore {
  readonly name = 'Cloudinary';
  private readonly productFolder: string;

  constructor(
    private readonly settings: CloudinarySettings,
    private readonly sdk: Sdk = cloudinarySdk,
  ) {
    this.sdk.config({
      cloud_name: settings.cloudName,
      api_key: settings.apiKey,
      api_secret: settings.apiSecret,
      secure: true,
    });
    this.productFolder = `${settings.folder}/products`;
  }

  async save(name: string, full: Buffer): Promise<StoredImage> {
    const uploaded = await this.upload(full, name);
    return {
      path: uploaded.secure_url,
      thumbnailPath: this.sdk.url(uploaded.public_id, {
        secure: true,
        transformation: THUMBNAIL,
      }),
    };
  }

  async remove(addresses: (string | null)[]) {
    const ids = new Set(
      addresses
        .map((address) => this.publicIdOf(address))
        .filter((id): id is string => id !== null),
    );
    await Promise.all(
      [...ids].map((id) =>
        this.sdk.uploader
          .destroy(id, { invalidate: true })
          .catch(() => undefined),
      ),
    );
  }

  private upload(buffer: Buffer, name: string) {
    return new Promise<UploadApiResponse>((resolve, reject) => {
      const stream = this.sdk.uploader.upload_stream(
        {
          folder: this.productFolder,
          public_id: name,
          resource_type: 'image',
          overwrite: false,
          timeout: UPLOAD_TIMEOUT_MS,
        },
        (error, result) =>
          error || !result
            ? reject(new Error(error?.message ?? 'No upload result'))
            : resolve(result),
      );
      stream.end(buffer);
    });
  }

  // The public id of an image this store uploaded:
  //   https://res.cloudinary.com/<cloud>/image/upload/[transformations/][v123/]antiqo/products/<uuid>[.webp]
  // Anything else (another cloud, a local path) gives null.
  private publicIdOf(address: string | null): string | null {
    if (!address) {
      return null;
    }
    let url: URL;
    try {
      url = new URL(address);
    } catch {
      return null;
    }
    const prefix = `/${this.settings.cloudName}/image/upload/`;
    if (
      url.hostname !== 'res.cloudinary.com' ||
      !url.pathname.startsWith(prefix)
    ) {
      return null;
    }
    const marker = `/${this.productFolder}/`;
    const at = url.pathname.indexOf(marker);
    if (at === -1) {
      return null;
    }
    const file = url.pathname.slice(at + marker.length);
    const id = file.replace(/\.[a-z0-9]+$/i, '');
    return /^[A-Za-z0-9-]+$/.test(id) ? `${this.productFolder}/${id}` : null;
  }
}
