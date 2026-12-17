import { Router } from "express";
import { authenticate, authorize } from "../../middleware/authenticate.js";
import {
  deleteCategory,
  getAdminCategories,
  patchCategory,
  postCategory,
} from "./category.controller.js";

const adminCategoryRouter = Router();
adminCategoryRouter.use(authenticate, authorize("ADMIN"));
adminCategoryRouter.get("/", getAdminCategories);
adminCategoryRouter.post("/", postCategory);
adminCategoryRouter.patch("/:id", patchCategory);
adminCategoryRouter.delete("/:id", deleteCategory);

export { adminCategoryRouter };
