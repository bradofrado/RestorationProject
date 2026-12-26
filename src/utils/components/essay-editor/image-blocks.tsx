import { createReactBlockSpec } from '@blocknote/react';
import { useState } from 'react';
import { z } from 'zod';
import { parseImages } from '~/utils/essay-document/schema';
import { jsonParse } from '~/utils/utils';
import Button from '../base/buttons/button';
import { ImageUploadModal } from '../blocks/image/image-upload-modal';
import { BlockControls, ControlInput, HeightInput } from './block-controls';
import { BlockPreview } from './block-preview';

interface PickImagesProps {
  label: string;
  multiple?: boolean;
  onPick: (urls: string[]) => void;
}

const uploadedSchema = jsonParse(z.array(z.object({ url: z.string() })));

const PickImages = ({ label, multiple = false, onPick }: PickImagesProps) => {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <Button mode="secondary" onClick={() => setIsOpen(true)}>
        {label}
      </Button>
      {/* It loads every uploaded image, so only while it is open */}
      {isOpen && (
        <ImageUploadModal
          isOpen
          multiple={multiple}
          onClose={() => setIsOpen(false)}
          onConfirm={({ content, properties }) => {
            setIsOpen(false);
            onPick(
              multiple
                ? uploadedSchema.parse(properties ?? '[]').map(({ url }) => url)
                : [content]
            );
          }}
        />
      )}
    </>
  );
};

export const createEssayImageSpec = createReactBlockSpec(
  {
    type: 'essayImage',
    content: 'none',
    propSchema: {
      url: { default: '' },
      alt: { default: '' },
      height: { default: 200 },
    },
  },
  {
    render: ({ block, editor }) => {
      const update = (props: Partial<typeof block.props>) =>
        editor.updateBlock(block, { props });
      return (
        <div className="w-full">
          <BlockControls>
            <PickImages
              label={block.props.url ? 'Change image' : 'Choose image'}
              onPick={([url]) => url && update({ url })}
            />
            <HeightInput
              height={block.props.height}
              onChange={(height) => update({ height })}
            />
            <ControlInput
              label="Description"
              className="w-64"
              value={block.props.alt}
              onChange={(alt) => update({ alt })}
            />
          </BlockControls>
          <BlockPreview block={block} />
        </div>
      );
    },
  }
);

type CarouselImage = ReturnType<typeof parseImages>[number];

const CarouselImages = ({
  images,
  onChange,
}: {
  images: CarouselImage[];
  onChange: (images: CarouselImage[]) => void;
}) => {
  const move = (from: number, to: number) => {
    const next = images.slice();
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  };

  return (
    <ol className="flex w-full flex-col gap-2">
      {images.map(({ url, alt }, i) => (
        <li key={`${i} ${url}`} className="flex flex-wrap items-center gap-2">
          <img src={url} alt="" className="h-10 w-14 rounded object-cover" />
          <ControlInput
            label={`Description ${i + 1}`}
            className="w-56"
            value={alt}
            onChange={(alt) =>
              onChange(images.map((x, j) => (j === i ? { ...x, alt } : x)))
            }
          />
          <Button
            mode="secondary"
            aria-label={`Move image ${i + 1} up`}
            disabled={i === 0}
            onClick={() => move(i, i - 1)}
          >
            ↑
          </Button>
          <Button
            mode="secondary"
            aria-label={`Move image ${i + 1} down`}
            disabled={i === images.length - 1}
            onClick={() => move(i, i + 1)}
          >
            ↓
          </Button>
          <Button
            mode="secondary"
            aria-label={`Remove image ${i + 1}`}
            onClick={() => onChange(images.filter((_, j) => j !== i))}
          >
            Remove
          </Button>
        </li>
      ))}
    </ol>
  );
};

export const createCarouselSpec = createReactBlockSpec(
  {
    type: 'carousel',
    content: 'none',
    propSchema: { images: { default: '[]' }, height: { default: 200 } },
  },
  {
    render: ({ block, editor }) => {
      const images = parseImages(block.props.images);
      const setImages = (next: CarouselImage[]) =>
        editor.updateBlock(block, { props: { images: JSON.stringify(next) } });
      return (
        <div className="w-full">
          <BlockControls>
            <PickImages
              label="Add images"
              multiple
              onPick={(urls) =>
                setImages([...images, ...urls.map((url) => ({ url, alt: '' }))])
              }
            />
            <HeightInput
              height={block.props.height}
              onChange={(height) =>
                editor.updateBlock(block, { props: { height } })
              }
            />
            <CarouselImages images={images} onChange={setImages} />
          </BlockControls>
          <BlockPreview block={block} />
        </div>
      );
    },
  }
);
