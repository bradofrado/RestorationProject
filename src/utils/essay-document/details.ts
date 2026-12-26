import { z } from 'zod';

/** What people can change about an essay besides its text */
export const essayDetailsSchema = z.object({
  title: z.string().trim().min(1, 'Enter a title'),
  description: z.string().trim(),
  url: z
    .string()
    .trim()
    .regex(
      /^[^\s/?#%]+$/,
      'Enter an address without spaces or the characters / ? # %'
    ),
});
export type EssayDetails = z.infer<typeof essayDetailsSchema>;
