import { ObjectId } from "mongodb";
import type { Request, Response } from "express";
import {
  CategoryError,
  createCategory,
  deactivateCategory,
  listAdminCategories,
  listPublicCategories,
  updateCategory,
} from "./category.service.js";
import { createCategorySchema, updateCategorySchema } from "./category.validation.js";

function sendCategoryError(error: unknown, res: Response): boolean {
  if (!(error instanceof CategoryError)) return false;
  const status = error.code === "CATEGORY_NOT_FOUND" ? 404 : 409;
  res.status(status).json({ success: false, message: error.message });
  return true;
}

function parseCategoryId(value: unknown): ObjectId | null {
  return typeof value === "string" && ObjectId.isValid(value) ? new ObjectId(value) : null;
}

export async function getPublicCategories(_req: Request, res: Response): Promise<void> {
  const categories = await listPublicCategories();
  res.status(200).json({ success: true, categories });
}

export async function getAdminCategories(_req: Request, res: Response): Promise<void> {
  const categories = await listAdminCategories();
  res.status(200).json({ success: true, categories });
}

export async function postCategory(req: Request, res: Response): Promise<void> {
  const parsed = createCategorySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: "Invalid category details.", errors: parsed.error.flatten() });
    return;
  }

  try {
    const category = await createCategory(parsed.data);
    res.status(201).json({ success: true, message: "Category created.", category });
  } catch (error) {
    if (sendCategoryError(error, res)) return;
    throw error;
  }
}

export async function patchCategory(req: Request, res: Response): Promise<void> {
  const id = parseCategoryId(req.params.id);
  if (!id) {
    res.status(400).json({ success: false, message: "Invalid category ID." });
    return;
  }

  const parsed = updateCategorySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: "Invalid category update.", errors: parsed.error.flatten() });
    return;
  }

  try {
    const category = await updateCategory(id, parsed.data);
    res.status(200).json({ success: true, message: "Category updated.", category });
  } catch (error) {
    if (sendCategoryError(error, res)) return;
    throw error;
  }
}

export async function deleteCategory(req: Request, res: Response): Promise<void> {
  const id = parseCategoryId(req.params.id);
  if (!id) {
    res.status(400).json({ success: false, message: "Invalid category ID." });
    return;
  }

  try {
    const category = await deactivateCategory(id);
    res.status(200).json({ success: true, message: "Category deactivated.", category });
  } catch (error) {
    if (sendCategoryError(error, res)) return;
    throw error;
  }
}
