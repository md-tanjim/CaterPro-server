import { z } from "zod";

export const managerApplicationListQuerySchema = z.object({
  status: z.enum(["INCOMPLETE", "PENDING", "APPROVED", "REJECTED", "SUSPENDED"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const managerRejectionSchema = z.object({
  rejectionReason: z.string().trim().min(10).max(500),
}).strict();

export type ManagerApplicationListQuery = z.infer<typeof managerApplicationListQuerySchema>;
