import { z } from "zod";

export const updateUserProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    image: z.string().url().max(2048).nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide at least one profile field to update.",
  });

export type UpdateUserProfileInput = z.infer<typeof updateUserProfileSchema>;
