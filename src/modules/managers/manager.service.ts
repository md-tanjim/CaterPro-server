import { MongoServerError, ObjectId, type Collection } from "mongodb";
import { getDatabase, getMongoClient } from "../../config/db.js";
import type { ManagerApplicationInput, UpdateManagerApplicationInput } from "./manager.validation.js";
import type { ManagerApplicationListQuery } from "./manager.admin.validation.js";
import type { ManagerStatusChangeInput } from "./manager.status.validation.js";

export type ManagerStatus = "INCOMPLETE" | "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED";

export interface ManagerDocument {
  _id: ObjectId;
  userId: ObjectId;
  businessName: string | null;
  description: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  address: {
    city: string | null;
    area: string | null;
    streetAddress: string | null;
  };
  logo: string | null;
  coverImage: string | null;
  profileCompleted: boolean;
  status: ManagerStatus;
  review: {
    reviewedBy: ObjectId | null;
    reviewedAt: Date | null;
    rejectionReason: string | null;
  };
  createdAt: Date;
  updatedAt: Date;
  revision?: number;
  statusAudit?: Array<{
    changedBy: ObjectId;
    changedAt: Date;
    previousStatus: "APPROVED" | "SUSPENDED";
    newStatus: "APPROVED" | "SUSPENDED";
    reason: string;
  }>;
}

export type ManagerReviewErrorCode =
  | "APPLICATION_NOT_FOUND"
  | "APPLICATION_NOT_PENDING"
  | "APPLICANT_NOT_CUSTOMER";

export class ManagerReviewError extends Error {
  constructor(public readonly code: ManagerReviewErrorCode, message: string) {
    super(message);
    this.name = "ManagerReviewError";
  }
}

export type ManagerStatusChangeErrorCode =
  | "APPLICATION_NOT_FOUND"
  | "INVALID_STATUS_TRANSITION"
  | "STATUS_CHANGED";

export class ManagerStatusChangeError extends Error {
  constructor(public readonly code: ManagerStatusChangeErrorCode, message: string) {
    super(message);
    this.name = "ManagerStatusChangeError";
  }
}

function managers(): Collection<ManagerDocument> {
  return getDatabase().collection<ManagerDocument>("managers");
}

export async function ensureManagerIndexes(): Promise<void> {
  await managers().createIndex({ userId: 1 }, { unique: true, name: "manager_user_unique" });
  await managers().createIndex({ status: 1, createdAt: -1 }, { name: "manager_status_createdAt" });
}

export async function getManagerApplication(userId: string) {
  return managers().findOne({ userId: new ObjectId(userId) });
}

export async function updateManagerApplication(
  userId: string,
  input: UpdateManagerApplicationInput,
) {
  const userObjectId = new ObjectId(userId);
  const collection = managers();
  const existing = await collection.findOne({ userId: userObjectId });

  if (!existing) {
    throw new Error("MANAGER_APPLICATION_NOT_FOUND");
  }
  if (existing.status !== "PENDING" && existing.status !== "REJECTED") {
    throw new Error("MANAGER_APPLICATION_NOT_EDITABLE");
  }

  const fields: Record<string, unknown> = { updatedAt: new Date() };
  for (const key of [
    "businessName",
    "description",
    "contactEmail",
    "contactPhone",
    "address",
    "logo",
    "coverImage",
  ] as const) {
    if (input[key] !== undefined) fields[key] = input[key];
  }

  // A rejected application returns to the review queue after the applicant edits it.
  if (existing.status === "REJECTED") {
    fields.status = "PENDING";
    fields.review = { reviewedBy: null, reviewedAt: null, rejectionReason: null };
  }

  // updatedAt is a compare-and-set guard: an Admin review racing this edit wins
  // or the edit wins, but a stale edit cannot overwrite a newly reviewed record.
  const revisionFilter = existing.revision === undefined
    ? { revision: { $exists: false } }
    : { revision: existing.revision };

  const result = await collection.updateOne(
    {
      _id: existing._id,
      userId: userObjectId,
      status: existing.status,
      updatedAt: existing.updatedAt,
      ...revisionFilter,
    },
    { $set: fields, $inc: { revision: 1 } },
  );

  if (result.matchedCount !== 1) {
    throw new Error("MANAGER_APPLICATION_STATE_CHANGED");
  }

  return collection.findOne({ _id: existing._id });
}

export async function submitManagerApplication(userId: string, input: ManagerApplicationInput) {
  const userObjectId = new ObjectId(userId);
  const collection = managers();
  const existing = await collection.findOne({ userId: userObjectId });
  const now = new Date();

  const applicationFields = {
    businessName: input.businessName,
    description: input.description,
    contactEmail: input.contactEmail,
    contactPhone: input.contactPhone,
    address: input.address,
    logo: input.logo ?? null,
    coverImage: input.coverImage ?? null,
    profileCompleted: true,
    updatedAt: now,
  };

  if (existing) {
    if (existing.status === "PENDING") {
      throw new Error("MANAGER_APPLICATION_ALREADY_PENDING");
    }
    if (existing.status === "APPROVED" || existing.status === "SUSPENDED") {
      throw new Error("MANAGER_APPLICATION_NOT_EDITABLE");
    }

    const update = await collection.updateOne(
      { _id: existing._id, status: existing.status },
      {
        $set: {
          ...applicationFields,
          status: "PENDING",
          review: { reviewedBy: null, reviewedAt: null, rejectionReason: null },
        },
      },
    );

    if (update.matchedCount !== 1) {
      throw new Error("MANAGER_APPLICATION_STATE_CHANGED");
    }
    return collection.findOne({ _id: existing._id });
  }

  const document: ManagerDocument = {
    _id: new ObjectId(),
    userId: userObjectId,
    ...applicationFields,
    status: "PENDING",
    review: { reviewedBy: null, reviewedAt: null, rejectionReason: null },
    statusAudit: [],
    createdAt: now,
  };

  try {
    await collection.insertOne(document);
  } catch (error) {
    // The unique userId index is the final guard against simultaneous first-time
    // submissions. Convert its duplicate-key race into the same safe 409 conflict
    // as an already-existing pending application.
    if (error instanceof MongoServerError && error.code === 11000) {
      throw new Error("MANAGER_APPLICATION_ALREADY_PENDING");
    }
    throw error;
  }

  return document;
}

export async function listManagerApplications(query: ManagerApplicationListQuery) {
  const filter = query.status ? { status: query.status } : {};
  const skip = (query.page - 1) * query.limit;
  const collection = managers();

  const [applications, total] = await Promise.all([
    collection.find(filter).sort({ createdAt: -1 }).skip(skip).limit(query.limit).toArray(),
    collection.countDocuments(filter),
  ]);

  return {
    applications,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function approveManagerApplication(applicationId: string, reviewerId: string) {
  const applicationObjectId = new ObjectId(applicationId);
  const reviewerObjectId = new ObjectId(reviewerId);
  const session = getMongoClient().startSession();

  try {
    const approved = await session.withTransaction(async () => {
      const application = await managers().findOne(
        { _id: applicationObjectId },
        { session },
      );

      if (!application) {
        throw new ManagerReviewError("APPLICATION_NOT_FOUND", "Manager application not found.");
      }
      if (application.status !== "PENDING") {
        throw new ManagerReviewError(
          "APPLICATION_NOT_PENDING",
          "Only pending manager applications can be approved.",
        );
      }

      const users = getDatabase().collection("user");
      const userUpdate = await users.updateOne(
        { _id: application.userId, role: "CUSTOMER" },
        { $set: { role: "CATERING_MANAGER", updatedAt: new Date() } },
        { session },
      );

      if (userUpdate.matchedCount !== 1) {
        throw new ManagerReviewError(
          "APPLICANT_NOT_CUSTOMER",
          "The applicant is not an eligible Customer account.",
        );
      }

      const now = new Date();
      const applicationUpdate = await managers().updateOne(
        { _id: applicationObjectId, status: "PENDING" },
        {
          $set: {
            status: "APPROVED",
            review: { reviewedBy: reviewerObjectId, reviewedAt: now, rejectionReason: null },
            updatedAt: now,
          },
        },
        { session },
      );

      if (applicationUpdate.matchedCount !== 1) {
        throw new ManagerReviewError(
          "APPLICATION_NOT_PENDING",
          "The application was already reviewed. Refresh the application list.",
        );
      }

      return managers().findOne(
        { _id: applicationObjectId },
        { session },
      );
    });

    if (!approved) {
      throw new Error("Manager approval transaction returned no application.");
    }
    return approved;
  } finally {
    await session.endSession();
  }
}

export async function rejectManagerApplication(
  applicationId: string,
  reviewerId: string,
  rejectionReason: string,
) {
  const now = new Date();
  const result = await managers().updateOne(
    { _id: new ObjectId(applicationId), status: "PENDING" },
    {
      $set: {
        status: "REJECTED",
        review: {
          reviewedBy: new ObjectId(reviewerId),
          reviewedAt: now,
          rejectionReason,
        },
        updatedAt: now,
      },
    },
  );

  if (result.matchedCount !== 1) {
    const application = await managers().findOne({ _id: new ObjectId(applicationId) });
    if (!application) {
      throw new ManagerReviewError("APPLICATION_NOT_FOUND", "Manager application not found.");
    }
    throw new ManagerReviewError(
      "APPLICATION_NOT_PENDING",
      "Only pending manager applications can be rejected.",
    );
  }

  return managers().findOne({ _id: new ObjectId(applicationId) });
}

export async function changeManagerStatus(
  applicationId: string,
  adminId: string,
  input: ManagerStatusChangeInput,
) {
  const applicationObjectId = new ObjectId(applicationId);
  const application = await managers().findOne({ _id: applicationObjectId });

  if (!application) {
    throw new ManagerStatusChangeError("APPLICATION_NOT_FOUND", "Manager application not found.");
  }

  const isAllowedTransition =
    (application.status === "APPROVED" && input.status === "SUSPENDED") ||
    (application.status === "SUSPENDED" && input.status === "APPROVED");

  if (!isAllowedTransition) {
    throw new ManagerStatusChangeError(
      "INVALID_STATUS_TRANSITION",
      "Only approved managers can be suspended, and only suspended managers can be reactivated.",
    );
  }

  const previousStatus = application.status as "APPROVED" | "SUSPENDED";
  const now = new Date();
  const result = await managers().updateOne(
    { _id: applicationObjectId, status: previousStatus },
    {
      $set: {
        status: input.status,
        updatedAt: now,
      },
      $push: {
        statusAudit: {
          changedBy: new ObjectId(adminId),
          changedAt: now,
          previousStatus,
          newStatus: input.status,
          reason: input.reason,
        },
      },
    },
  );

  if (result.matchedCount !== 1) {
    throw new ManagerStatusChangeError(
      "STATUS_CHANGED",
      "The manager status changed during this request. Refresh and try again.",
    );
  }

  return managers().findOne({ _id: applicationObjectId });
}
