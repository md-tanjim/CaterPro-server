import { Router } from "express";
import { authenticate, authorize } from "../../middleware/authenticate.js";
import { changeAdminUserRole, getAdminUserById, getAdminUsers } from "./admin.controller.js";

const adminRouter = Router();

adminRouter.use(authenticate, authorize("ADMIN"));
adminRouter.get("/users", getAdminUsers);
adminRouter.get("/users/:id", getAdminUserById);
adminRouter.patch("/users/:id/role", changeAdminUserRole);

export { adminRouter };
