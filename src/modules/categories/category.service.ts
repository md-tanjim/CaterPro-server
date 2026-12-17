import { getDatabase } from "../../config/db.js";
import type { CreateCategoryInput, UpdateCategoryInput } from "./category.validation.js";

type CategoryDocument = {
  _id?: import("mongodb").ObjectId;
  name: string;
  normalizedName: string;
  slug: string;
  description: string;
  imageUrl: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
};

function categories() {
  return getDatabase().collection<CategoryDocument>("categories");
}

function toSlug(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function serializeCategory(category: CategoryDocument) {
  return {
    id: category._id?.toString() ?? "",
    name: category.name,
    slug: category.slug,
    description: category.description,
    imageUrl: category.imageUrl,
    isActive: category.isActive,
    createdAt: category.createdAt,
    updatedAt: category.updatedAt,
  };
}

export class CategoryError extends Error {
  constructor(
    public readonly code: "CATEGORY_NOT_FOUND" | "CATEGORY_NAME_EXISTS" | "CATEGORY_SLUG_CONFLICT",
    message: string,
  ) {
    super(message);
    this.name = "CategoryError";
  }
}

export async function ensureCategoryIndexes(): Promise<void> {
  await categories().createIndexes([
    { key: { normalizedName: 1 }, name: "category_normalized_name_unique", unique: true },
    { key: { slug: 1 }, name: "category_slug_unique", unique: true },
    { key: { isActive: 1, name: 1 }, name: "category_public_active_name" },
  ]);
}

function throwDuplicateCategoryError(error: unknown): never {
  if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
    const keyPattern = "keyPattern" in error ? error.keyPattern as Record<string, unknown> : {};
    if ("normalizedName" in keyPattern) {
      throw new CategoryError("CATEGORY_NAME_EXISTS", "A category with this name already exists.");
    }
    throw new CategoryError("CATEGORY_SLUG_CONFLICT", "This category name conflicts with an existing category URL. Choose a different name.");
  }
  throw error;
}

export async function listPublicCategories() {
  const documents = await categories()
    .find({ isActive: true })
    .sort({ name: 1, _id: 1 })
    .toArray();
  return documents.map(serializeCategory);
}

export async function listAdminCategories() {
  const documents = await categories()
    .find({})
    .sort({ createdAt: -1, _id: -1 })
    .toArray();
  return documents.map(serializeCategory);
}

export async function createCategory(input: CreateCategoryInput) {
  const now = new Date();
  const name = input.name.trim();
  const document: Omit<CategoryDocument, "_id"> = {
    name,
    normalizedName: name.toLocaleLowerCase("en"),
    slug: toSlug(name),
    description: input.description.trim(),
    imageUrl: input.imageUrl?.trim() || null,
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };

  try {
    const result = await categories().insertOne(document);
    return serializeCategory({ ...document, _id: result.insertedId } as CategoryDocument);
  } catch (error) {
    throwDuplicateCategoryError(error);
  }
}

export async function updateCategory(categoryId: import("mongodb").ObjectId, input: UpdateCategoryInput) {
  const current = await categories().findOne({ _id: categoryId });
  if (!current) throw new CategoryError("CATEGORY_NOT_FOUND", "Category not found.");

  const update: Record<string, unknown> = { updatedAt: new Date() };
  if (input.name !== undefined) {
    const name = input.name.trim();
    update.name = name;
    update.normalizedName = name.toLocaleLowerCase("en");
    update.slug = toSlug(name);
  }
  if (input.description !== undefined) update.description = input.description.trim();
  if (input.imageUrl !== undefined) update.imageUrl = input.imageUrl?.trim() || null;
  if (input.isActive !== undefined) update.isActive = input.isActive;

  try {
    const result = await categories().findOneAndUpdate(
      { _id: categoryId },
      { $set: update },
      { returnDocument: "after" },
    );
    if (!result) throw new CategoryError("CATEGORY_NOT_FOUND", "Category not found.");
    return serializeCategory(result);
  } catch (error) {
    throwDuplicateCategoryError(error);
  }
}

export async function deactivateCategory(categoryId: import("mongodb").ObjectId) {
  const result = await categories().findOneAndUpdate(
    { _id: categoryId, isActive: true },
    { $set: { isActive: false, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (result) return serializeCategory(result);

  const existing = await categories().findOne({ _id: categoryId });
  if (!existing) throw new CategoryError("CATEGORY_NOT_FOUND", "Category not found.");
  return serializeCategory(existing);
}
