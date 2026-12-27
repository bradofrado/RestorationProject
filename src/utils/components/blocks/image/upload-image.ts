import {
  ImageUploadResponse,
  imageUploadResponseSchema,
} from '~/utils/types/image';

export const uploadImage = async (file: File): Promise<ImageUploadResponse> => {
  const formData = new FormData();
  formData.append('file', file);
  const response = await fetch('/api/upload', {
    method: 'POST',
    body: formData,
  });
  if (!response.ok) {
    // Our own refusals say what is wrong, and other errors are not for people
    throw new Error(response.status < 500 ? await response.text() : '');
  }
  return imageUploadResponseSchema.parse(await response.json());
};
