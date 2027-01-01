import { z } from 'zod';

import { getZodErrorMessage } from '@/utils/zod-i18n-map';

export const NotesCreateDialogSchema = z
  .object({
    title: z.string().min(1, {
      error: getZodErrorMessage('zod.notes.title.empty'),
    }),
    content: z.string().min(1, {
      error: getZodErrorMessage('zod.notes.content.empty'),
    }),
    status: z.object({
      id: z.number(),
      code: z.string(),
      title: z.string(),
    }),
    assignedUser: z
      .object({
        id: z.number(),
        name: z.string(),
      })
      .optional(),
    hashtagIds: z.array(z.number()).optional(),
    isFavorite: z.boolean().optional(),
  })
  .passthrough();

export const notesEditDialogSchema = z
  .object({
    title: z.string().min(1, {
      error: getZodErrorMessage('zod.notes.title.empty'),
    }),
    content: z.string().min(1, {
      error: getZodErrorMessage('zod.notes.content.empty'),
    }),
    status: z
      .object({
        id: z.number(),
        code: z.string(),
        title: z.string(),
      })
      .optional(),
    assignedUser: z
      .object({
        id: z.number(),
        name: z.string(),
      })
      .optional(),
    hashtagIds: z.array(z.number()).optional(),
    isFavorite: z.boolean().optional(),
  })
  .passthrough();
