import { ObjectId } from "mongodb";
import { getDatabase } from "../../config/db.js";
import type { UserProfile } from "../users/user.service.js";
import type { AdminUserListQuery, AdminUserRoleChangeInput } from "./admin.validation.js";

function users() {
  return getDatabase().collection("user");
}

const safeUserProjection = {
  _id: 1,
  name: 1,
  email: 1,
  image: 1,
  role: 1,
  createdAt: 1,
  updatedAt: 1,
} as const;

function serializeUser(user: Record<string, any>): UserProfile {
  return {
    id: user._id.toString(),
    name: typeof user.name === "string" ? user.name : "",
    email: typeof user.email === "string" ? user.email : "",
    image: typeof user.image === "string" ? user.image : null,
    role: user.role,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  } as UserProfile;
}

function escapeRegex(value: string): string {
  const specialCharacters = ".*+?^${}()|[]\\";
  return [...value].map((character) =>
    specialCharacters.includes(character) ? "\\" + character : character,
  ).join("");
}

export class AdminUserRoleChangeError extends Error {
  constructor(
    public readonly code: "USER_NOT_FOUND" | "ROLE_CHANGE_NOT_ALLOWED",
    message: string,
  ) {
    super(message);
    this.name = "AdminUserRoleChangeError";
  }
}

export async function listUsers(query: AdminUserListQuery) {
  const filter: Record<string, unknown> = {};
  if (query.role) filter.role = query.role;
  if (query.search) {
    const search = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [{ name: search }, { email: search }];
  }

  const skip = (query.page - 1) * query.limit;
  const [documents, total] = await Promise.all([
    users()
      .find(filter, { projection: safeUserProjection })
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(query.limit)
      .toArray(),
    users().countDocuments(filter),
  ]);

  return {
    users: documents.map((user) => serializeUser(user)),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function getUserById(userId: string): Promise<(UserProfile & {
  managerApplication?: {
    id: string;
    businessName: string | null;
    status: string;
    statusAudit: Array<{
      changedBy: string;
      changedAt: Date;
      previousStatus: "APPROVED" | "SUSPENDED";
      newStatus: "APPROVED" | "SUSPENDED";
      reason: string;
    }>;
  } | null;
}) | null> {
  const id = new ObjectId(userId);
  const user = await users().findOne({ _id: id }, { projection: safeUserProjection });
  if (!user) return null;

  const profile = serializeUser(user);
  if (profile.role !== "CATERING_MANAGER") return { ...profile, managerApplication: null };

  const application = await getDatabase().collection("managers").findOne(
    { userId: id },
    { projection: { _id: 1, businessName: 1, status: 1, statusAudit: 1 } },
  );

  return {
    ...profile,
    managerApplication: application ? {
      id: application._id.toString(),
      businessName: typeof application.businessName === "string" ? application.businessName : null,
      status: application.status,
      statusAudit: Array.isArray(application.statusAudit)
        ? application.statusAudit.map((entry: any) => ({
            changedBy: entry.changedBy.toString(),
            changedAt: entry.changedAt,
            previousStatus: entry.previousStatus,
            newStatus: entry.newStatus,
            reason: entry.reason,
          }))
        : [],
    } : null,
  };
}

export async function changeCustomerRole(
  userId: string,
  input: AdminUserRoleChangeInput,
): Promise<UserProfile> {
  const id = new ObjectId(userId);
  const result = await users().updateOne(
    { _id: id, role: "CUSTOMER" },
    { $set: { role: input.role, updatedAt: new Date() } },
  );

  if (result.matchedCount !== 1) {
    const existing = await users().findOne({ _id: id }, { projection: { _id: 1, role: 1 } });
    if (!existing) {
      throw new AdminUserRoleChangeError("USER_NOT_FOUND", "User not found.");
    }
    throw new AdminUserRoleChangeError(
      "ROLE_CHANGE_NOT_ALLOWED",
      "Only Customer accounts can be promoted to Admin. Manager promotion requires an approved manager application.",
    );
  }

  const updated = await getUserById(userId);
  if (!updated) throw new AdminUserRoleChangeError("USER_NOT_FOUND", "User not found.");
  return updated;
}
