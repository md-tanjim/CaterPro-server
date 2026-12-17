import { z } from "zod";

const hostedImageUrl = z.string().trim().url().max(2048).refine((value) => {
  try { const url = new URL(value); return url.protocol === "https:" && url.hostname === "i.ibb.co"; }
  catch { return false; }
}, "Use an HTTPS image URL hosted by ImgBB.");

export const menuItemSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().min(5).max(500),
  foodCategory: z.enum(["MAIN_COURSE", "APPETIZER", "DESSERT", "BEVERAGE", "OTHER"]),
  imageUrl: hostedImageUrl.nullable().optional(),
}).strict();

const fields = {
  name: z.string().trim().min(3).max(100),
  description: z.string().trim().min(10).max(1000),
  categoryId: z.string().regex(/^[a-f\d]{24}$/i),
  imageUrl: hostedImageUrl,
  pricePerPerson: z.number().positive().finite().max(1_000_000).refine(v => Number.isInteger(v * 100), "Maximum two decimal places."),
  minimumGuests: z.number().int().positive().max(100_000),
  additionalInformation: z.string().trim().max(2000).nullable().optional(),
  menuItems: z.array(menuItemSchema).max(50),
};

export const createPackageSchema = z.object(fields).strict();
export const updatePackageSchema = z.object(fields).partial().strict().refine(v => Object.keys(v).length > 0);
export const packageAvailabilitySchema = z.object({ status: z.enum(["ACTIVE", "INACTIVE"]) }).strict();
export type CreatePackageInput = z.infer<typeof createPackageSchema>;
export type UpdatePackageInput = z.infer<typeof updatePackageSchema>;
