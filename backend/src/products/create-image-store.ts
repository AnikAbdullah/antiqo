import { CloudinaryImageStore } from './cloudinary-image-store';
import { ImageStore, LocalImageStore } from './image-store';

// Cloudinary when its three settings are present, else the local disk.
// Shared by the app and the seed script, so both store images the same way.
export function createImageStore(
  get: (key: string) => string | undefined,
): ImageStore {
  const cloudName = get('CLOUDINARY_CLOUD_NAME');
  const apiKey = get('CLOUDINARY_API_KEY');
  const apiSecret = get('CLOUDINARY_API_SECRET');
  if (cloudName && apiKey && apiSecret) {
    return new CloudinaryImageStore({
      cloudName,
      apiKey,
      apiSecret,
      folder: get('CLOUDINARY_FOLDER') || 'antiqo',
    });
  }
  return new LocalImageStore();
}
