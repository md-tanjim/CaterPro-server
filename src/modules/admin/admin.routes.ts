import { Router } from "express";
import { authenticate, authorize } from "../../middleware/authenticate.js";
import { getAdminUserById, getAdminUsers } from "./admin.controller.js";

const adminRouter = Router();

adminRouter.use(authenticate, authorize("ADMIN"));
adminRouter.get("/users", getAdminUsers);
adminRouter.get("/users/:id", getAdminUserById);

export { adminRouter };
