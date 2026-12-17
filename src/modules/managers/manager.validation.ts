import { z } from "zod";

export const managerApplicationSchema = z.object({
  businessName: z.string().trim().min(2).max(100),
  description: z.string().trim().min(20).max(2000),
  contactEmail: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  contactPhone: z.string().trim().regex(/^\+?[0-9][0-9\s-]{6,18}$/, "Enter a valid phone number."),
  address: z.object({
    city: z.string().trim().min(2).max(80),
    area: z.string().trim().min(2).max(80),
    streetAddress: z.string().trim().min(5).max(200),
  }).strict(),
  logo: z.string().url().nullable().optional(),
  coverImage: z.string().url().nullable().optional(),
}).strict();

export const updateManagerApplicationSchema = managerApplicationSchema
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide at least one manager application field to update.",
  });

export type ManagerApplicationInput = z.infer<typeof managerApplicationSchema>;
export type UpdateManagerApplicationInput = z.infer<typeof updateManagerApplicationSchema>;
