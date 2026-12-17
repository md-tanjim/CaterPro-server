import { ObjectId, type Collection } from "mongodb";
import { getDatabase, getMongoClient } from "../../config/db.js";
import type { CreatePackageInput, UpdatePackageInput } from "./package.validation.js";

type PackageStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";
type FoodCategory = "MAIN_COURSE" | "APPETIZER" | "DESSERT" | "BEVERAGE" | "OTHER";
interface MenuItem { _id: ObjectId; name: string; description: string; foodCategory: FoodCategory; imageUrl: string | null }
interface PackageDocument {
  _id: ObjectId; managerId: ObjectId; categoryId: ObjectId; name: string; description: string;
  imageUrl: string; pricePerPerson: number; minimumGuests: number; additionalInformation: string | null;
  menuItems: MenuItem[]; status: PackageStatus; createdAt: Date; updatedAt: Date; archivedAt: Date | null;
}
const packages = (): Collection<PackageDocument> => getDatabase().collection("packages");

export class PackageError extends Error {
  constructor(public readonly code: "PACKAGE_NOT_FOUND" | "CATEGORY_NOT_AVAILABLE" | "PACKAGE_ARCHIVED", message: string) {
    super(message); this.name = "PackageError";
  }
}

export async function ensurePackageIndexes(): Promise<void> {
  await packages().createIndexes([
    { key: { managerId: 1, createdAt: -1, _id: -1 }, name: "package_manager_created" },
    { key: { managerId: 1, status: 1, createdAt: -1 }, name: "package_manager_status" },
    { key: { categoryId: 1, status: 1 }, name: "package_category_status" },
    { key: { status: 1, createdAt: -1 }, name: "package_status_created" },
  ]);
}

async function managerIdFor(userId: string): Promise<ObjectId> {
  const manager = await getDatabase().collection("managers").findOne(
    { userId: new ObjectId(userId), status: "APPROVED" }, { projection: { _id: 1 } },
  );
  if (!manager) throw new PackageError("PACKAGE_NOT_FOUND", "Active manager account not found.");
  return manager._id as ObjectId;
}

async function assertActiveCategory(id: ObjectId): Promise<void> {
  const category = await getDatabase().collection("categories").findOne({ _id: id, isActive: true }, { projection: { _id: 1 } });
  if (!category) throw new PackageError("CATEGORY_NOT_AVAILABLE", "Choose an existing active category.");
}

function menuItems(items: CreatePackageInput["menuItems"]): MenuItem[] {
  return items.map(item => ({
    _id: new ObjectId(), name: item.name.trim(), description: item.description.trim(),
    foodCategory: item.foodCategory, imageUrl: item.imageUrl?.trim() || null,
  }));
}

function serialize(doc: PackageDocument) {
  return {
    id: doc._id.toString(), categoryId: doc.categoryId.toString(), name: doc.name,
    description: doc.description, imageUrl: doc.imageUrl, pricePerPerson: doc.pricePerPerson,
    minimumGuests: doc.minimumGuests, additionalInformation: doc.additionalInformation,
    menuItems: doc.menuItems.map(item => ({
      id: item._id.toString(), name: item.name, description: item.description,
      foodCategory: item.foodCategory, imageUrl: item.imageUrl,
    })),
    status: doc.status, createdAt: doc.createdAt, updatedAt: doc.updatedAt, archivedAt: doc.archivedAt,
  };
}

export async function listMyPackages(userId: string) {
  const managerId = await managerIdFor(userId);
  return (await packages().find({ managerId }).sort({ createdAt: -1, _id: -1 }).toArray()).map(serialize);
}

export async function getMyPackage(userId: string, id: ObjectId) {
  const doc = await packages().findOne({ _id: id, managerId: await managerIdFor(userId) });
  return doc ? serialize(doc) : null;
}

export async function createMyPackage(userId: string, input: CreatePackageInput) {
  const managerId = await managerIdFor(userId);
  const categoryId = new ObjectId(input.categoryId);
  await assertActiveCategory(categoryId);
  const now = new Date();
  const doc: PackageDocument = {
    _id: new ObjectId(), managerId, categoryId, name: input.name.trim(), description: input.description.trim(),
    imageUrl: input.imageUrl, pricePerPerson: input.pricePerPerson, minimumGuests: input.minimumGuests,
    additionalInformation: input.additionalInformation?.trim() || null, menuItems: menuItems(input.menuItems),
    status: "ACTIVE", createdAt: now, updatedAt: now, archivedAt: null,
  };
  await packages().insertOne(doc);
  return serialize(doc);
}

export async function updateMyPackage(userId: string, id: ObjectId, input: UpdatePackageInput) {
  const managerId = await managerIdFor(userId);
  const current = await packages().findOne({ _id: id, managerId });
  if (!current) throw new PackageError("PACKAGE_NOT_FOUND", "Package not found.");
  if (current.status === "ARCHIVED") throw new PackageError("PACKAGE_ARCHIVED", "Archived packages cannot be edited.");
  if (input.categoryId) await assertActiveCategory(new ObjectId(input.categoryId));
  const set: Record<string, unknown> = { updatedAt: new Date() };
  for (const key of ["name", "description", "imageUrl", "pricePerPerson", "minimumGuests", "additionalInformation"] as const) {
    if (input[key] !== undefined) set[key] = key === "additionalInformation" ? (input[key]?.trim() || null)
      : typeof input[key] === "string" ? input[key].trim() : input[key];
  }
  if (input.categoryId) set.categoryId = new ObjectId(input.categoryId);
  if (input.menuItems) set.menuItems = menuItems(input.menuItems);
  const updated = await packages().findOneAndUpdate(
    { _id: id, managerId, status: { $ne: "ARCHIVED" } }, { $set: set }, { returnDocument: "after" },
  );
  if (!updated) throw new PackageError("PACKAGE_NOT_FOUND", "Package not found.");
  return serialize(updated);
}

export async function changeMyPackageAvailability(userId: string, id: ObjectId, status: "ACTIVE" | "INACTIVE") {
  const managerId = await managerIdFor(userId);
  const updated = await packages().findOneAndUpdate(
    { _id: id, managerId, status: { $ne: "ARCHIVED" } },
    { $set: { status, updatedAt: new Date() } }, { returnDocument: "after" },
  );
  if (updated) return serialize(updated);
  const existing = await packages().findOne({ _id: id, managerId });
  if (!existing) throw new PackageError("PACKAGE_NOT_FOUND", "Package not found.");
  throw new PackageError("PACKAGE_ARCHIVED", "Archived packages cannot be reactivated.");
}

export async function deleteMyPackage(userId: string, id: ObjectId) {
  const managerId = await managerIdFor(userId);
  const session = getMongoClient().startSession();
  try {
    const result = await session.withTransaction(async () => {
      const current = await packages().findOne({ _id: id, managerId }, { session });
      if (!current) throw new PackageError("PACKAGE_NOT_FOUND", "Package not found.");
      if (current.status === "ARCHIVED") return { action: "ARCHIVED" as const, package: serialize(current) };
      const booking = await getDatabase().collection("bookings").findOne(
        { $or: [{ packageId: id }, { "packageSnapshot.packageId": id.toString() }] },
        { projection: { _id: 1 }, session },
      );
      if (booking) {
        const now = new Date();
        const archived = await packages().findOneAndUpdate(
          { _id: id, managerId, status: current.status },
          { $set: { status: "ARCHIVED", archivedAt: now, updatedAt: now } },
          { returnDocument: "after", session },
        );
        if (!archived) throw new Error("Package state changed during deletion.");
        return { action: "ARCHIVED" as const, package: serialize(archived) };
      }
      const deleted = await packages().deleteOne({ _id: id, managerId, status: current.status }, { session });
      if (deleted.deletedCount !== 1) throw new Error("Package state changed during deletion.");
      return { action: "DELETED" as const, package: null };
    });
    if (!result) throw new Error("Package deletion transaction returned no result.");
    return result;
  } finally { await session.endSession(); }
}
