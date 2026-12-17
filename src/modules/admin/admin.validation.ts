import { z } from "zod";

export const adminUserListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  role: z.enum(["CUSTOMER", "CATERING_MANAGER", "ADMIN"]).optional(),
  search: z.string().trim().min(1).max(100).optional(),
}).strict();

// The Admin user-management action intentionally supports only CUSTOMER → ADMIN.
// Catering Manager promotion must go through the manager application approval transaction.
export const adminUserRoleChangeSchema = z.object({
  role: z.literal("ADMIN"),
}).strict();

export type AdminUserListQuery = z.infer<typeof adminUserListQuerySchema>;
export type AdminUserRoleChangeInput = z.infer<typeof adminUserRoleChangeSchema>;
