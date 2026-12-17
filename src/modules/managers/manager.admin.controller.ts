import { ObjectId } from "mongodb";
import type { Request, Response } from "express";
import {
  approveManagerApplication,
  changeManagerStatus,
  listManagerApplications,
  ManagerReviewError,
  ManagerStatusChangeError,
  rejectManagerApplication,
} from "./manager.service.js";
import {
  managerApplicationListQuerySchema,
  managerRejectionSchema,
} from "./manager.admin.validation.js";
import { managerStatusChangeSchema } from "./manager.status.validation.js";

function sendReviewError(error: unknown, res: Response): boolean {
  if (!(error instanceof ManagerReviewError)) return false;

  const status = error.code === "APPLICATION_NOT_FOUND" ? 404 : 409;
  res.status(status).json({ success: false, message: error.message });
  return true;
}

export async function getManagerApplications(req: Request, res: Response): Promise<void> {
  const parsed = managerApplicationListQuerySchema.safeParse(req.query);

  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Invalid application list filters.",
      errors: parsed.error.flatten(),
    });
    return;
  }

  const result = await listManagerApplications(parsed.data);
  res.status(200).json({ success: true, ...result });
}

export async function approveManagerApplicationByAdmin(req: Request, res: Response): Promise<void> {
  const id = typeof req.params.id === "string" ? req.params.id : "";

  if (!ObjectId.isValid(id)) {
    res.status(400).json({ success: false, message: "Invalid manager application ID." });
    return;
  }

  try {
    const application = await approveManagerApplication(id, req.authUser!.id);
    res.status(200).json({
      success: true,
      message: "Manager application approved. The user is now a Catering Manager.",
      application,
    });
  } catch (error) {
    if (sendReviewError(error, res)) return;
    throw error;
  }
}

export async function rejectManagerApplicationByAdmin(req: Request, res: Response): Promise<void> {
  const id = typeof req.params.id === "string" ? req.params.id : "";

  if (!ObjectId.isValid(id)) {
    res.status(400).json({ success: false, message: "Invalid manager application ID." });
    return;
  }

  const parsed = managerRejectionSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "A valid rejection reason is required.",
      errors: parsed.error.flatten(),
    });
    return;
  }

  try {
    const application = await rejectManagerApplication(id, req.authUser!.id, parsed.data.rejectionReason);
    res.status(200).json({
      success: true,
      message: "Manager application rejected.",
      application,
    });
  } catch (error) {
    if (sendReviewError(error, res)) return;
    throw error;
  }
}

export async function changeManagerStatusByAdmin(req: Request, res: Response): Promise<void> {
  const id = typeof req.params.id === "string" ? req.params.id : "";

  if (!ObjectId.isValid(id)) {
    res.status(400).json({ success: false, message: "Invalid manager application ID." });
    return;
  }

  const parsed = managerStatusChangeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "A valid manager status and reason are required.",
      errors: parsed.error.flatten(),
    });
    return;
  }

  try {
    const application = await changeManagerStatus(id, req.authUser!.id, parsed.data);
    res.status(200).json({
      success: true,
      message: parsed.data.status === "SUSPENDED"
        ? "Catering Manager suspended."
        : "Catering Manager reactivated.",
      application,
    });
  } catch (error) {
    if (error instanceof ManagerStatusChangeError) {
      const status = error.code === "APPLICATION_NOT_FOUND" ? 404 : 409;
      res.status(status).json({ success: false, message: error.message });
      return;
    }
    throw error;
  }
}
