'use client';
import { PhotographIcon } from '@heroicons/react/outline';
import { useState } from 'react';
import { MAX_IMAGE_MEGABYTES } from '~/utils/image-file';

interface UploadFileProps {
  onChange: (file: File) => void | Promise<void>;
}
export const UploadFile: React.FunctionComponent<UploadFileProps> = ({
  onChange,
}) => {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const onSelectImage = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!event.target.files) return;
    const file = event.target.files[0];
    if (!file) return;

    const ret = onChange(file);
    if (ret && 'then' in ret) {
      setIsLoading(true);
      setError('');
      ret
        .then(() => setIsLoading(false))
        .catch((error: unknown) => {
          setError(
            (error instanceof Error && error.message) ||
              'There was an error uploading the image'
          );
          setIsLoading(false);
        });
    }
  };
  return (
    <div className="mt-2 flex justify-center rounded-lg border border-dashed border-gray-900/25 px-6 py-10">
      <div className="text-center">
        <PhotographIcon
          aria-hidden="true"
          className="mx-auto h-12 w-12 text-gray-300"
        />
        {isLoading ? (
          <span className="text-sm text-gray-600">Uploading...</span>
        ) : (
          <>
            <div className="mt-4 flex justify-center text-sm leading-6 text-gray-600">
              <label
                htmlFor="file-upload"
                className="hover:text-primary-lighter relative cursor-pointer rounded-md bg-white font-semibold text-primary focus-within:outline-none focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2"
              >
                <span>Upload a file</span>
                <input
                  id="file-upload"
                  name="file-upload"
                  type="file"
                  className="sr-only"
                  onChange={onSelectImage}
                />
              </label>
              <p className="pl-1">or drag and drop</p>
            </div>
            <p className="text-xs leading-5 text-gray-600">
              PNG, JPG, GIF or WebP up to {MAX_IMAGE_MEGABYTES} MB
            </p>
          </>
        )}
        {error ? <p className="text-sm text-red-500">{error}</p> : null}
      </div>
    </div>
  );
};
