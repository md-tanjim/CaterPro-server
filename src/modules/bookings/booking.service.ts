import { ObjectId, type Collection, type Document } from "mongodb";
import { getDatabase } from "../../config/db.js";
import type { BookingListQuery, CreateBookingInput } from "./booking.validation.js";

type BookingStatus = "PENDING" | "CONFIRMED" | "REJECTED" | "CANCELLED" | "PREPARATION" | "IN_PROGRESS" | "COMPLETED";
type BookingDocument = {
  _id: ObjectId;
  customerId: ObjectId;
  managerId: ObjectId;
  packageId: ObjectId;
  packageSnapshot: {
    packageId: string;
    name: string;
    description: string;
    imageUrl: string;
    category: { id: string; name: string };
    pricePerPerson: number;
    minimumGuests: number;
    menuItems: Array<{ id: string; name: string; description: string; foodCategory: string; imageUrl: string | null }>;
    manager: {
      businessName: string | null;
      contactEmail: string | null;
      contactPhone: string | null;
      address: { city: string | null; area: string | null; streetAddress: string | null };
    };
  };
  event: { type: CreateBookingInput["eventType"]; date: string; location: string; guestCount: number; specialInstructions: string | null };
  pricing: { pricePerPerson: number; guestCount: number; totalAmount: number; currency: "BDT" };
  status: BookingStatus;
  paymentStatus: "UNPAID";
  createdAt: Date;
  updatedAt: Date;
  cancelledAt: Date | null;
};

const bookings = (): Collection<BookingDocument> => getDatabase().collection<BookingDocument>("bookings");

export class BookingError extends Error {
  constructor(
    public readonly code: "PACKAGE_NOT_AVAILABLE" | "GUEST_COUNT_BELOW_MINIMUM" | "BOOKING_NOT_FOUND" | "BOOKING_NOT_CANCELLABLE",
    message: string,
  ) {
    super(message);
    this.name = "BookingError";
  }
}

export async function ensureBookingIndexes(): Promise<void> {
  await bookings().createIndexes([
    { key: { customerId: 1, createdAt: -1, _id: -1 }, name: "booking_customer_created" },
    { key: { managerId: 1, status: 1, createdAt: -1 }, name: "booking_manager_status_created" },
    { key: { packageId: 1, createdAt: -1 }, name: "booking_package_created" },
  ]);
}

async function loadBookablePackage(packageId: ObjectId) {
  const pipeline: Document[] = [
    { $match: { _id: packageId, status: "ACTIVE" } },
    { $lookup: { from: "categories", localField: "categoryId", foreignField: "_id", as: "category" } },
    { $unwind: "$category" },
    { $match: { "category.isActive": true } },
    { $lookup: { from: "managers", localField: "managerId", foreignField: "_id", as: "manager" } },
    { $unwind: "$manager" },
    { $match: { "manager.status": "APPROVED" } },
    { $project: {
      _id: 1, managerId: 1, name: 1, description: 1, imageUrl: 1, pricePerPerson: 1, minimumGuests: 1,
      menuItems: 1,
      category: { _id: "$category._id", name: "$category.name" },
      manager: {
        businessName: "$manager.businessName", contactEmail: "$manager.contactEmail",
        contactPhone: "$manager.contactPhone", address: "$manager.address",
      },
    } },
    { $limit: 1 },
  ];
  const [item] = await getDatabase().collection("packages").aggregate<Record<string, any>>(pipeline).toArray();
  return item ?? null;
}

function serializeBooking(doc: BookingDocument) {
  return {
    id: doc._id.toString(),
    packageId: doc.packageId.toString(),
    packageSnapshot: doc.packageSnapshot,
    event: doc.event,
    pricing: doc.pricing,
    status: doc.status,
    paymentStatus: doc.paymentStatus,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    cancelledAt: doc.cancelledAt,
  };
}

export async function createCustomerBooking(customerId: string, input: CreateBookingInput) {
  const packageId = new ObjectId(input.packageId);
  const item = await loadBookablePackage(packageId);
  if (!item) throw new BookingError("PACKAGE_NOT_AVAILABLE", "This package is no longer available for booking.");
  if (input.guestCount < item.minimumGuests) {
    throw new BookingError("GUEST_COUNT_BELOW_MINIMUM", `This package requires at least ${item.minimumGuests} guests.`);
  }

  const pricePerPerson = item.pricePerPerson as number;
  const now = new Date();
  const document: BookingDocument = {
    _id: new ObjectId(),
    customerId: new ObjectId(customerId),
    managerId: item.managerId as ObjectId,
    packageId,
    packageSnapshot: {
      packageId: packageId.toString(),
      name: item.name,
      description: item.description,
      imageUrl: item.imageUrl,
      category: { id: (item.category._id as ObjectId).toString(), name: item.category.name },
      pricePerPerson,
      minimumGuests: item.minimumGuests,
      menuItems: (item.menuItems ?? []).map((menu: Record<string, unknown>) => ({
        id: (menu._id as ObjectId).toString(),
        name: menu.name as string,
        description: menu.description as string,
        foodCategory: menu.foodCategory as string,
        imageUrl: (menu.imageUrl as string | null) ?? null,
      })),
      manager: {
        businessName: item.manager.businessName ?? null,
        contactEmail: item.manager.contactEmail ?? null,
        contactPhone: item.manager.contactPhone ?? null,
        address: {
          city: item.manager.address?.city ?? null,
          area: item.manager.address?.area ?? null,
          streetAddress: item.manager.address?.streetAddress ?? null,
        },
      },
    },
    event: {
      type: input.eventType,
      date: input.eventDate,
      location: input.eventLocation.trim(),
      guestCount: input.guestCount,
      specialInstructions: input.specialInstructions?.trim() || null,
    },
    pricing: {
      pricePerPerson,
      guestCount: input.guestCount,
      totalAmount: Number((pricePerPerson * input.guestCount).toFixed(2)),
      currency: "BDT",
    },
    status: "PENDING",
    paymentStatus: "UNPAID",
    createdAt: now,
    updatedAt: now,
    cancelledAt: null,
  };

  await bookings().insertOne(document);
  return serializeBooking(document);
}

export async function listCustomerBookings(customerId: string, query: BookingListQuery) {
  const filter = {
    customerId: new ObjectId(customerId),
    ...(query.status ? { status: query.status } : {}),
  };
  const skip = (query.page - 1) * query.limit;
  const [documents, total] = await Promise.all([
    bookings().find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(query.limit).toArray(),
    bookings().countDocuments(filter),
  ]);
  return {
    bookings: documents.map(serializeBooking),
    pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
  };
}

export async function getCustomerBooking(customerId: string, bookingId: ObjectId) {
  const document = await bookings().findOne({ _id: bookingId, customerId: new ObjectId(customerId) });
  return document ? serializeBooking(document) : null;
}

export async function cancelCustomerBooking(customerId: string, bookingId: ObjectId) {
  const now = new Date();
  const updated = await bookings().findOneAndUpdate(
    { _id: bookingId, customerId: new ObjectId(customerId), status: "PENDING" },
    { $set: { status: "CANCELLED", cancelledAt: now, updatedAt: now } },
    { returnDocument: "after" },
  );
  if (updated) return serializeBooking(updated);

  const existing = await bookings().findOne({ _id: bookingId, customerId: new ObjectId(customerId) }, { projection: { _id: 1 } });
  if (!existing) throw new BookingError("BOOKING_NOT_FOUND", "Booking not found.");
  throw new BookingError("BOOKING_NOT_CANCELLABLE", "Only pending bookings can be cancelled.");
}
