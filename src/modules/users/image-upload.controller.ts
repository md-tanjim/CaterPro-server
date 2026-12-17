import type { Request, Response } from "express";
import { ImageUploadError, uploadProfileImage } from "./image-upload.service.js";

export async function uploadMyProfileImage(req: Request, res: Response): Promise<void> {
  if (!req.file) {
    res.status(400).json({
      success: false,
      message: "Choose a JPEG, PNG or WebP image smaller than 5 MB.",
    });
    return;
  }

  try {
    const url = await uploadProfileImage(req.file);
    res.status(200).json({
      success: true,
      message: "Image uploaded successfully.",
      image: { url },
    });
  } catch (error) {
    if (error instanceof ImageUploadError) {
      res.status(error.statusCode).json({ success: false, message: error.message });
      return;
    }

    res.status(502).json({
      success: false,
      message: "The image could not be uploaded. Please try again.",
    });
  }
}
