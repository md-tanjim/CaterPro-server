import { ObjectId } from "mongodb";
import type { Request, Response } from "express";
import { getPublicPackageById, listFeaturedPackages, listPublicPackages } from "./public-package.service.js";
import { featuredPackageQuerySchema, publicPackageQuerySchema } from "./public-package.validation.js";

export async function getPublicPackageList(req: Request, res: Response): Promise<void> {
  const parsed = publicPackageQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Invalid package search filters.",
      errors: parsed.error.flatten(),
    });
    return;
  }

  const result = await listPublicPackages(parsed.data);
  res.status(200).json({ success: true, ...result });
}

export async function getPublicPackageDetails(req: Request, res: Response): Promise<void> {
  const rawId = req.params.id;
  if (typeof rawId !== "string" || !ObjectId.isValid(rawId)) {
    res.status(400).json({ success: false, message: "Invalid package ID." });
    return;
  }

  const item = await getPublicPackageById(new ObjectId(rawId));
  if (!item) {
    res.status(404).json({ success: false, message: "Package not found." });
    return;
  }

  res.status(200).json({ success: true, package: item });
}

export async function getFeaturedPackages(req: Request, res: Response): Promise<void> {
  const parsed = featuredPackageQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      message: "Invalid featured package query.",
      errors: parsed.error.flatten(),
    });
    return;
  }

  const packages = await listFeaturedPackages(parsed.data.limit);
  res.status(200).json({ success: true, packages });
}
