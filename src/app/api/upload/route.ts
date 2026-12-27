import { getViewer } from '~/server/auth';
import { uploadImage } from '~/server/dao/image';
import { prisma } from '~/server/db';
import { websiteActor } from '~/server/services/actor';
import { canEditAnyEssay } from '~/server/services/essay-access';
import {
  getImageType,
  MAX_IMAGE_MEGABYTES,
  MAX_IMAGE_SIZE,
} from '~/utils/image-file';
import { ImageUploadResponse } from '~/utils/types/image';

const TOO_LARGE = `The image is larger than ${MAX_IMAGE_MEGABYTES} MB`;
/** For the parts of the request around the file */
const FORM_SIZE = 10_000;

// The page shows the text of a refusal to the person
export const POST = async (req: Request) => {
  const viewer = await getViewer();
  if (!viewer) return new Response('Sign in to upload', { status: 401 });
  if (!(await canEditAnyEssay(prisma, websiteActor(viewer)))) {
    return new Response('Only people who can edit an essay can upload images', {
      status: 403,
    });
  }

  // Before reading all of it. The size of the file itself is checked below.
  if (Number(req.headers.get('Content-Length')) > MAX_IMAGE_SIZE + FORM_SIZE) {
    return new Response(TOO_LARGE, { status: 413 });
  }
  const formData = await req.formData();
  const file = formData.get('file');
  if (!file || !(file instanceof File)) {
    return new Response('No file uploaded', { status: 400 });
  }
  if (file.size > MAX_IMAGE_SIZE) {
    return new Response(TOO_LARGE, { status: 413 });
  }
  const type = getImageType(
    new Uint8Array(await file.slice(0, 16).arrayBuffer())
  );
  if (!type) {
    return new Response('The file is not a PNG, JPG, GIF or WebP image', {
      status: 415,
    });
  }

  const response = await uploadImage(file, type);
  const data: ImageUploadResponse = {
    url: response.url,
  };
  return new Response(JSON.stringify(data), { status: 200 });
};
