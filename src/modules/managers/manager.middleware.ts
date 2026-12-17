import { ObjectId } from "mongodb";
import type { NextFunction, Request, Response } from "express";
import { getDatabase } from "../../config/db.js";

/**
 * Use after authenticate and authorize("CATERING_MANAGER") on manager-only
 * business routes. A manager role alone is insufficient: the application
 * must still be APPROVED and not suspended.
 */
export async function requireActiveManager(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  if (!req.authUser || req.authUser.role !== "CATERING_MANAGER") {
    res.status(403).json({
      success: false,
      message: "An active Catering Manager account is required.",
    });
    return;
  }

  const manager = await getDatabase()
    .collection("managers")
    .findOne(
      { userId: new ObjectId(req.authUser.id), status: "APPROVED" },
      { projection: { _id: 1 } },
    );

  if (!manager) {
    res.status(403).json({
      success: false,
      message: "Your Catering Manager account is not active.",
    });
    return;
  }

  next();
}
