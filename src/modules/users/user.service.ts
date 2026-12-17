import { ObjectId } from "mongodb";
import { getDatabase } from "../../config/db.js";
import type { UpdateUserProfileInput } from "./user.validation.js";

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  image: string | null;
  role: "CUSTOMER" | "CATERING_MANAGER" | "ADMIN";
  createdAt: Date;
  updatedAt: Date;
}

function users() {
  return getDatabase().collection("user");
}

export async function getUserProfile(userId: string): Promise<UserProfile | null> {
  const user = await users().findOne(
    { _id: new ObjectId(userId) },
    {
      projection: {
        _id: 1,
        name: 1,
        email: 1,
        image: 1,
        role: 1,
        createdAt: 1,
        updatedAt: 1,
      },
    },
  );

  if (!user) return null;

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

export async function updateUserProfile(
  userId: string,
  input: UpdateUserProfileInput,
): Promise<UserProfile | null> {
  const update: Record<string, unknown> = {
    updatedAt: new Date(),
  };

  if (input.name !== undefined) update.name = input.name;
  if (input.image !== undefined) update.image = input.image;

  const result = await users().updateOne(
    { _id: new ObjectId(userId) },
    { $set: update },
  );

  if (result.matchedCount !== 1) return null;

  return getUserProfile(userId);
}
