'use client';

import dynamic from 'next/dynamic';
import { type FC, useState } from 'react';
import { type DataComponent } from '../utils/types';
import z from 'zod';
import { SettingsComponentSettingsSchema } from '../utils/settings-component';
import { useParseSettings } from '../utils/parse-settings';

export const imageSettingsSchema = SettingsComponentSettingsSchema.extend({
  alt: z.optional(z.string()),
  height: z.coerce.number(),
});
export type ImageSettings = z.infer<typeof imageSettingsSchema>;

/** Loads when a reader first opens an image, to keep the essay page small */
export const Lightbox = dynamic(() => import('../../base/lightbox'), {
  ssr: false,
});

interface ImageButtonProps {
  url: string;
  alt: string;
  height: number;
  onClick: () => void;
}

/** An image in an essay, which opens the lightbox */
export const ImageButton = ({
  url,
  alt,
  height,
  onClick,
}: ImageButtonProps) => (
  <div className="py-2" style={{ height }}>
    <button
      type="button"
      aria-label={`View full screen${alt && `: ${alt}`}`}
      className="mx-auto block h-full max-w-full cursor-zoom-in"
      onClick={({ currentTarget }) => {
        // Safari does not focus a button on click, and the lightbox gives the
        // focus back to what had it
        currentTarget.focus();
        onClick();
      }}
    >
      <img className="h-full object-contain" src={url} alt={alt} />
    </button>
  </div>
);

export const ImageBlock: FC<DataComponent> = ({ data }) => {
  const settings = useParseSettings(data.properties, imageSettingsSchema, {
    alt: 'Image',
    height: 200,
  });
  const [isOpen, setIsOpen] = useState(false);
  if (!data.content || data.content === 'custom')
    return <div className="rounded-md bg-gray-100 p-4">No image</div>;

  const image = { url: data.content, alt: settings.alt ?? '' };
  return (
    <>
      <ImageButton
        {...image}
        height={settings.height}
        onClick={() => setIsOpen(true)}
      />
      {isOpen && <Lightbox images={[image]} onClose={() => setIsOpen(false)} />}
    </>
  );
};
