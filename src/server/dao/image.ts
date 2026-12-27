import { list, ListBlobResult, put, PutBlobResult } from '@vercel/blob';

/** Pass the type that the file really has, which is how browsers will read it */
export const uploadImage = async (
  imageFile: File,
  { contentType, extension }: { contentType: string; extension: string }
): Promise<PutBlobResult> => {
  const name = imageFile.name
    .replace(/\.[^.]*$/, '')
    .replace(/[^\p{L}\p{N}._ -]+/gu, '-');
  const path = `restoration/${name || 'image'}.${extension}`;
  const blob = await put(path, imageFile, { access: 'public', contentType });

  return blob;
};

export const getImages = async (): Promise<ListBlobResult> => {
  const images = await list({
    prefix: 'restoration/',
  });

  return images;
};
