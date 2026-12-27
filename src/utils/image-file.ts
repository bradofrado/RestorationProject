/** Vercel refuses a request of more than 4.5 MB, so this leaves some room */
export const MAX_IMAGE_MEGABYTES = 4;
export const MAX_IMAGE_SIZE = MAX_IMAGE_MEGABYTES * 1024 * 1024;

const startsWith = (bytes: Uint8Array, start: string, offset = 0) =>
  Array.from(start).every(
    (character, i) => bytes[offset + i] === character.charCodeAt(0)
  );

/**
 * What a file is, from its first bytes. Its name and the type that the browser
 * sends can say anything. Leaves out SVG, which can hold scripts.
 */
export const getImageType = (bytes: Uint8Array) => {
  if (startsWith(bytes, '\x89PNG\r\n\x1a\n')) {
    return { contentType: 'image/png', extension: 'png' };
  }
  if (startsWith(bytes, '\xff\xd8\xff')) {
    return { contentType: 'image/jpeg', extension: 'jpg' };
  }
  if (startsWith(bytes, 'GIF87a') || startsWith(bytes, 'GIF89a')) {
    return { contentType: 'image/gif', extension: 'gif' };
  }
  if (startsWith(bytes, 'RIFF') && startsWith(bytes, 'WEBP', 8)) {
    return { contentType: 'image/webp', extension: 'webp' };
  }
  return null;
};
