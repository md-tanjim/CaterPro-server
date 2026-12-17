import { ObjectId } from "mongodb";
import type { Request, Response } from "express";
import { PackageError, changeMyPackageAvailability, createMyPackage, deleteMyPackage, getMyPackage, listMyPackages, updateMyPackage } from "./package.service.js";
import { createPackageSchema, packageAvailabilitySchema, updatePackageSchema } from "./package.validation.js";
import { ImageUploadError, uploadProfileImage } from "../users/image-upload.service.js";

function parseId(value: unknown): ObjectId | null {
  return typeof value === "string" && ObjectId.isValid(value) ? new ObjectId(value) : null;
}
function sendError(error: unknown, res: Response): boolean {
  if (!(error instanceof PackageError)) return false;
  res.status(error.code === "PACKAGE_NOT_FOUND" ? 404 : 409).json({ success: false, message: error.message });
  return true;
}

export async function getMyPackages(req: Request, res: Response) {
  res.status(200).json({ success: true, packages: await listMyPackages(req.authUser!.id) });
}
export async function getMyPackageById(req: Request, res: Response) {
  const id = parseId(req.params.id);
  if (!id) { res.status(400).json({ success: false, message: "Invalid package ID." }); return; }
  const item = await getMyPackage(req.authUser!.id, id);
  if (!item) { res.status(404).json({ success: false, message: "Package not found." }); return; }
  res.status(200).json({ success: true, package: item });
}
export async function postMyPackage(req: Request, res: Response) {
  const parsed = createPackageSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ success: false, message: "Invalid package details.", errors: parsed.error.flatten() }); return; }
  try { res.status(201).json({ success: true, message: "Package created.", package: await createMyPackage(req.authUser!.id, parsed.data) }); }
  catch (error) { if (!sendError(error, res)) throw error; }
}
export async function patchMyPackage(req: Request, res: Response) {
  const id = parseId(req.params.id);
  if (!id) { res.status(400).json({ success: false, message: "Invalid package ID." }); return; }
  const parsed = updatePackageSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ success: false, message: "Invalid package update.", errors: parsed.error.flatten() }); return; }
  try { res.status(200).json({ success: true, message: "Package updated.", package: await updateMyPackage(req.authUser!.id, id, parsed.data) }); }
  catch (error) { if (!sendError(error, res)) throw error; }
}
export async function patchMyPackageAvailability(req: Request, res: Response) {
  const id = parseId(req.params.id);
  if (!id) { res.status(400).json({ success: false, message: "Invalid package ID." }); return; }
  const parsed = packageAvailabilitySchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ success: false, message: "Invalid availability.", errors: parsed.error.flatten() }); return; }
  try { res.status(200).json({ success: true, package: await changeMyPackageAvailability(req.authUser!.id, id, parsed.data.status) }); }
  catch (error) { if (!sendError(error, res)) throw error; }
}
export async function deleteMyPackageById(req: Request, res: Response) {
  const id = parseId(req.params.id);
  if (!id) { res.status(400).json({ success: false, message: "Invalid package ID." }); return; }
  try {
    const result = await deleteMyPackage(req.authUser!.id, id);
    res.status(200).json({ success: true, message: result.action === "DELETED" ? "Package permanently deleted." : "Package archived because booking history references it.", ...result });
  } catch (error) { if (!sendError(error, res)) throw error; }
}
export async function uploadPackageImage(req: Request, res: Response) {
  if (!req.file) { res.status(400).json({ success: false, message: "Choose a JPEG, PNG or WebP image smaller than 5 MB." }); return; }
  try {
    const url = await uploadProfileImage(req.file);
    res.status(200).json({ success: true, message: "Image uploaded successfully.", image: { url } });
  } catch (error) {
    if (error instanceof ImageUploadError) { res.status(error.statusCode).json({ success: false, message: error.message }); return; }
    throw error;
  }
}
