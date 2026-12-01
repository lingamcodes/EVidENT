import { pickAndUploadImage } from './images';

/**
 * Square 1080px JPEG at 75%, stored at avatars/<userId>/photo-<ts>.jpg. Each one is
 * a new file: once saved as avatar_url it also joins the profile photo slideshow.
 */
export function pickAndUploadAvatar(userId: string) {
  return pickAndUploadImage({
    bucket: 'avatars',
    path: `${userId}/photo-${Date.now()}.jpg`,
    aspect: [1, 1],
    width: 1080,
    quality: 0.75,
  });
}
