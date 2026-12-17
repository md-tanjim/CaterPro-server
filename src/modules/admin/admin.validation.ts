import { z } from "zod";

export const adminUserListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  role: z.enum(["CUSTOMER", "CATERING_MANAGER", "ADMIN"]).optional(),
  search: z.string().trim().min(1).max(100).optional(),
}).strict();

export type AdminUserListQuery = z.infer<typeof adminUserListQuerySchema>;
