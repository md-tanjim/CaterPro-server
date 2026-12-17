import { Router } from "express";
import { authenticate, authorize } from "../../middleware/authenticate.js";
import { applyForManager, getMyManagerApplication } from "./manager.controller.js";
import {
  approveManagerApplicationByAdmin,
  getManagerApplications,
  rejectManagerApplicationByAdmin,
} from "./manager.admin.controller.js";

const managerRouter = Router();

managerRouter.use(authenticate);

managerRouter.get("/me", authorize("CUSTOMER", "CATERING_MANAGER"), getMyManagerApplication);
managerRouter.post("/apply", authorize("CUSTOMER"), applyForManager);

managerRouter.get("/applications", authorize("ADMIN"), getManagerApplications);
managerRouter.patch(
  "/applications/:id/approve",
  authorize("ADMIN"),
  approveManagerApplicationByAdmin,
);
managerRouter.patch(
  "/applications/:id/reject",
  authorize("ADMIN"),
  rejectManagerApplicationByAdmin,
);

export { managerRouter };
