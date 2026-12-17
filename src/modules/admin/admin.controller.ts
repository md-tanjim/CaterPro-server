import { ObjectId } from "mongodb";
import type { Request, Response } from "express";
import {
  changeCustomerRole,
  getUserById,
  listUsers,
  AdminUserRoleChangeError,
} from "./admin.service.js";
import {
  adminUserListQuerySchema,
  adminUserRoleChangeSchema,
} from "./admin.validation.js";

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

export async function changeAdminUserRole(req: Request, res: Response): Promise<void> {
  const id = typeof req.params.id === "string" ? req.params.id : "";
  if (!ObjectId.isValid(id)) {
    res.status(400).json({ success: false, message: "Invalid user ID." });
    return;
  }

  const parsed = adminUserRoleChangeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Only the supported Customer-to-Admin role promotion is allowed.",
      errors: parsed.error.flatten(),
    });
    return;
  }

  try {
    const user = await changeCustomerRole(id, parsed.data);
    res.status(200).json({
      success: true,
      message: "Customer account promoted to Admin.",
      user,
    });
  } catch (error) {
    if (error instanceof AdminUserRoleChangeError) {
      const status = error.code === "USER_NOT_FOUND" ? 404 : 409;
      res.status(status).json({ success: false, message: error.message });
      return;
    }
    throw error;
  }
}
