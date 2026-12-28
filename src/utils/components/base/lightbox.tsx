'use client';

import { Dialog } from '@headlessui/react';
import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from './buttons/shad-button';
import {
  Carousel,
  type CarouselApi,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from './carousel';

export interface LightboxProps {
  images: { url: string; alt: string }[];
  /** The image to open first */
  startIndex?: number;
  onClose: () => void;
}

// Below the image on a phone, where there is no room beside it
const arrowClass =
  '!bottom-2 !top-auto !translate-y-0 sm:!bottom-auto sm:!top-1/2 sm:!-translate-y-1/2';

/** Images over the whole screen, one at a time. It is open while it renders. */
const Lightbox = ({ images, startIndex = 0, onClose }: LightboxProps) => {
  const [api, setApi] = useState<CarouselApi>();
  // The carousel hears the arrow keys while the focus is in here
  const slidesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // The arrow button that was used is disabled at either end, and a disabled
    // button loses the focus
    const keepFocus = () => {
      if (!api?.canScrollPrev() || !api.canScrollNext())
        slidesRef.current?.focus();
    };
    api?.on('select', keepFocus);
    return () => {
      api?.off('select', keepFocus);
    };
  }, [api]);

  // Headless UI does this too, but not when it only loaded for this lightbox
  const [opener] = useState(() => document.activeElement);
  useEffect(
    () => () => {
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    },
    [opener]
  );

  return (
    <Dialog
      open
      onClose={onClose}
      initialFocus={slidesRef}
      aria-label="Image viewer"
      className="fixed inset-0 z-50 bg-black/90"
    >
      <Carousel
        aria-label="Images"
        className="h-full"
        opts={{ startIndex }}
        setApi={setApi}
      >
        <div ref={slidesRef} tabIndex={-1} className="outline-none">
          <CarouselContent className="ml-0">
            {images.map(({ url, alt }, i) => (
              <CarouselItem
                key={i}
                className="flex h-[100dvh] items-center justify-center px-4 py-16 sm:px-20"
                onClick={({ target, currentTarget }) =>
                  target === currentTarget && onClose()
                }
              >
                {/* White, because some drawings have no background of their own */}
                <img
                  src={url}
                  alt={alt}
                  className="max-h-full max-w-full bg-white object-contain"
                />
              </CarouselItem>
            ))}
          </CarouselContent>
        </div>
        {images.length > 1 && (
          <>
            <CarouselPrevious className={`left-2 sm:left-4 ${arrowClass}`} />
            <CarouselNext className={`right-2 sm:right-4 ${arrowClass}`} />
          </>
        )}
        <Button
          variant="outline"
          size="icon"
          className="absolute right-2 top-2 !size-11 rounded-none sm:right-4"
          onClick={onClose}
        >
          <X />
          <span className="sr-only">Close</span>
        </Button>
      </Carousel>
    </Dialog>
  );
};

export default Lightbox;
