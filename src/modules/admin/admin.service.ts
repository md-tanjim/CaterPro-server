import { ObjectId } from "mongodb";
import { getDatabase } from "../../config/db.js";
import type { UserProfile } from "../users/user.service.js";
import type { AdminUserListQuery } from "./admin.validation.js";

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

export async function getUserById(userId: string): Promise<UserProfile | null> {
  const user = await users().findOne(
    { _id: new ObjectId(userId) },
    { projection: safeUserProjection },
  );
  return user ? serializeUser(user) : null;
}
