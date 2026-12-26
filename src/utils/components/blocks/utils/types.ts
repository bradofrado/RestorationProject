import { EditableData } from '~/utils/types/page';
import z from 'zod';

export interface DataComponent {
  data: EditableData;
  className?: string;
}

export interface ConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (data: EditableData) => void;
}

const componentsTypes = [
  'Header',
  'Paragraph',
  'Timeline',
  'List',
  'Quote',
  'Image',
  'Footnotes',
  'Carousel',
  'Custom',
] as const;

export type ComponentType = (typeof componentsTypes)[number];
export const ComponentTypeSchema = z.custom<ComponentType>((val) => {
  return (componentsTypes as ReadonlyArray<string>).includes(val as string);
});
