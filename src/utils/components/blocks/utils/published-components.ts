import { CarouselBlock } from '../carousel/carousel';
import { CustomBlock } from '../custom/custom';
import { FootnotesBlock } from '../footnotes/footnotes';
import { HeaderBlock } from '../header/header';
import { ImageBlock } from '../image/image';
import { ListBlock } from '../list/list';
import { ParagraphBlock } from '../paragraph/paragraph';
import { QuoteBlock } from '../quote/quote';
import { TimelineBlock } from '../timeline/timeline';
import { type ComponentType, type DataComponent } from './types';

/** The blocks without their editors, which readers should not download */
export const publishedComponents: Record<
  ComponentType,
  React.FC<DataComponent>
> = {
  Header: HeaderBlock,
  Paragraph: ParagraphBlock,
  Timeline: TimelineBlock,
  List: ListBlock,
  Quote: QuoteBlock,
  Image: ImageBlock,
  Carousel: CarouselBlock,
  Footnotes: FootnotesBlock,
  Custom: CustomBlock,
};
