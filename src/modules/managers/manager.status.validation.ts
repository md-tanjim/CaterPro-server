import { z } from "zod";

export const managerStatusChangeSchema = z.object({
  status: z.enum(["APPROVED", "SUSPENDED"]),
  reason: z.string().trim().min(10).max(500),
}).strict();

export type ManagerStatusChangeInput = z.infer<typeof managerStatusChangeSchema>;
