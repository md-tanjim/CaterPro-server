import { z } from "zod";

const categoryNameSchema = z.string().trim().min(2, "Category name must be at least 2 characters.").max(80);
const categoryDescriptionSchema = z.string().trim().min(10, "Description must be at least 10 characters.").max(500);
const categoryImageSchema = z.string().trim().url("Enter a valid image URL.").max(2048).nullable().optional();

export const createCategorySchema = z.object({
  name: categoryNameSchema,
  description: categoryDescriptionSchema,
  imageUrl: categoryImageSchema,
}).strict();

export const updateCategorySchema = z.object({
  name: categoryNameSchema.optional(),
  description: categoryDescriptionSchema.optional(),
  imageUrl: categoryImageSchema,
  isActive: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: "Provide at least one category field to update.",
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
