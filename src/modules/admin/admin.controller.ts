import { ObjectId } from "mongodb";
import type { Request, Response } from "express";
import { getUserById, listUsers } from "./admin.service.js";
import { adminUserListQuerySchema } from "./admin.validation.js";

export async function getAdminUsers(req: Request, res: Response): Promise<void> {
  const parsed = adminUserListQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Invalid user list filters.",
      errors: parsed.error.flatten(),
    });
    return;
  }

  const result = await listUsers(parsed.data);
  res.status(200).json({ success: true, ...result });
}

export async function getAdminUserById(req: Request, res: Response): Promise<void> {
  const id = typeof req.params.id === "string" ? req.params.id : "";
  if (!ObjectId.isValid(id)) {
    res.status(400).json({ success: false, message: "Invalid user ID." });
    return;
  }

  const user = await getUserById(id);
  if (!user) {
    res.status(404).json({ success: false, message: "User not found." });
    return;
  }

  res.status(200).json({ success: true, user });
}
