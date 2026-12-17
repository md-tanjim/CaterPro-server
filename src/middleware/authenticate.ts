import { createRemoteJWKSet, jwtVerify } from "jose";
import { ObjectId } from "mongodb";
import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";
import { getDatabase } from "../config/db.js";
import type { AuthenticatedUser, UserRole } from "../types/auth.js";

const jwks = createRemoteJWKSet(
  new URL("/api/auth/jwks", env.BETTER_AUTH_URL),
);

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
    }
  }
}

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authorization = req.headers.authorization;

  if (!authorization?.startsWith("Bearer ")) {
    res.status(401).json({ success: false, message: "Authentication required." });
    return;
  }

  const token = authorization.slice("Bearer ".length).trim();

  if (!token) {
    res.status(401).json({ success: false, message: "Authentication required." });
    return;
  }

  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: env.BETTER_AUTH_URL,
      audience: env.BETTER_AUTH_URL,
    });

    if (typeof payload.sub !== "string" || !ObjectId.isValid(payload.sub)) {
      res.status(401).json({ success: false, message: "Invalid authentication token." });
      return;
    }

    // Resolve the current role from MongoDB. Never authorize from a role
    // copied out of a client-held JWT, because a manager may be suspended.
    const user = await getDatabase()
      .collection("user")
      .findOne(
        { _id: new ObjectId(payload.sub) },
        { projection: { name: 1, email: 1, image: 1, role: 1 } },
      );

    if (!user || !["CUSTOMER", "CATERING_MANAGER", "ADMIN"].includes(user.role)) {
      res.status(401).json({ success: false, message: "Account is unavailable." });
      return;
    }

    req.authUser = {
      id: payload.sub,
      name: typeof user.name === "string" ? user.name : "",
      email: typeof user.email === "string" ? user.email : "",
      image: typeof user.image === "string" ? user.image : null,
      role: user.role as UserRole,
    };

    next();
  } catch {
    res.status(401).json({ success: false, message: "Invalid or expired authentication token." });
  }
}

export function authorize(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ success: false, message: "Authentication required." });
      return;
    }

    if (!allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({
        success: false,
        message: "You do not have permission to perform this action.",
      });
      return;
    }

    next();
  };
}
