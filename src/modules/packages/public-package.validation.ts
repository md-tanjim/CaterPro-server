import { z } from "zod";

const objectId = z.string().regex(/^[0-9a-f]{24}$/i, "Invalid category ID.");

export const publicPackageQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  categoryId: objectId.optional(),
  minPrice: z.coerce.number().finite().min(0).max(1_000_000).optional(),
  maxPrice: z.coerce.number().finite().min(0).max(1_000_000).optional(),
  sort: z.enum(["newest", "price_asc", "price_desc"]).default("newest"),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(24).default(9),
}).strict().refine(
  (query) => query.minPrice === undefined || query.maxPrice === undefined || query.minPrice <= query.maxPrice,
  { message: "Minimum price cannot be greater than maximum price.", path: ["minPrice"] },
);

export const featuredPackageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(12).default(6),
}).strict();

export type PublicPackageQuery = z.infer<typeof publicPackageQuerySchema>;
