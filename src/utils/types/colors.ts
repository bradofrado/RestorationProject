import { z } from 'zod';

export type HexColor = `#${string}`;

export const PrimaryColor: HexColor = `#FFF`;

/** For a new topic, until someone picks another color */
export const DEFAULT_TOPIC_COLOR: HexColor = '#f1635c';

export const HexColorSchema = z.custom<HexColor>(
  (val) => typeof val == 'string' && val.startsWith('#')
);
