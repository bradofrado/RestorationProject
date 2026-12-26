import { type Metadata } from 'next';
import BomHeatmap from '~/utils/components/blocks/custom/bom-heatmap-names';

export const metadata: Metadata = { title: 'Book of Mormon names' };

export default function BomNamesHeatmap() {
  return (
    <div className="mx-auto w-full max-w-4xl">
      <BomHeatmap hideButton />
    </div>
  );
}
