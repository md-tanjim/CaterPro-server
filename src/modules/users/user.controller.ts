import type { Request, Response } from "express";
import { getUserProfile, updateUserProfile } from "./user.service.js";
import { updateUserProfileSchema } from "./user.validation.js";

export async function getMyProfile(req: Request, res: Response): Promise<void> {
  const profile = await getUserProfile(req.authUser!.id);

  if (!profile) {
    res.status(404).json({ success: false, message: "User profile not found." });
    return;
  }

  res.status(200).json({ success: true, profile });
}

export async function updateMyProfile(req: Request, res: Response): Promise<void> {
  const parsed = updateUserProfileSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Invalid profile update.",
      errors: parsed.error.flatten(),
    });
    return;
  }

  const profile = await updateUserProfile(req.authUser!.id, parsed.data);

  if (!profile) {
    res.status(404).json({ success: false, message: "User profile not found." });
    return;
  }

  res.status(200).json({
    success: true,
    message: "Profile updated successfully.",
    profile,
  });
}
