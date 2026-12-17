import type { Request, Response } from "express";
import { managerApplicationSchema } from "./manager.validation.js";
import { getManagerApplication, submitManagerApplication } from "./manager.service.js";

export async function getMyManagerApplication(req: Request, res: Response): Promise<void> {
  const application = await getManagerApplication(req.authUser!.id);
  res.status(200).json({ success: true, application });
}

export async function applyForManager(req: Request, res: Response): Promise<void> {
  const parsed = managerApplicationSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Invalid manager application.",
      errors: parsed.error.flatten(),
    });
    return;
  }

  try {
    const application = await submitManagerApplication(req.authUser!.id, parsed.data);
    res.status(201).json({
      success: true,
      message: "Manager application submitted for admin review.",
      application,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "MANAGER_APPLICATION_ALREADY_PENDING") {
      res.status(409).json({ success: false, message: "You already have a pending manager application." });
      return;
    }
    if (error instanceof Error && error.message === "MANAGER_APPLICATION_NOT_EDITABLE") {
      res.status(409).json({ success: false, message: "This manager profile cannot be changed through a new application." });
      return;
    }
    throw error;
  }
}
