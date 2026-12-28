'use client';

import { type FC, useState } from 'react';
import { type DataComponent } from '../utils/types';
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from '../../base/carousel';
import z from 'zod';
import { useParseSettings } from '../utils/parse-settings';
import { SettingsComponentSettingsSchema } from '../utils/settings-component';
import { ImageButton, imageSettingsSchema, Lightbox } from '../image/image';

export const carouselSettingsSchema = SettingsComponentSettingsSchema.extend({
  images: z.array(
    z.object({
      url: z.string(),
      alt: z.string(),
    })
  ),
}).extend(imageSettingsSchema.shape);

export type CarouselSettings = z.infer<typeof carouselSettingsSchema>;

export const CarouselBlock: FC<DataComponent> = ({ data }) => {
  const settings = useParseSettings(data.properties, carouselSettingsSchema, {
    images: [],
    height: 200,
    margin: 0,
    color: '#000',
  });
  const [openIndex, setOpenIndex] = useState<number>();

  if (settings.images.length === 0) return <PlaceHolder />;

  return (
    <>
      <Carousel className="w-full px-14">
        <CarouselContent>
          {settings.images.map(({ url, alt }, index) => (
            <CarouselItem key={index}>
              <ImageButton
                url={url}
                alt={alt}
                height={settings.height}
                onClick={() => setOpenIndex(index)}
              />
            </CarouselItem>
          ))}
        </CarouselContent>
        <CarouselPrevious />
        <CarouselNext />
      </Carousel>
      {openIndex !== undefined && (
        <Lightbox
          images={settings.images}
          startIndex={openIndex}
          onClose={() => setOpenIndex(undefined)}
        />
      )}
    </>
  );
};

const PlaceHolder: FC = () => {
  return <div className="rounded-md bg-gray-100 p-4">Select an Image</div>;
};
