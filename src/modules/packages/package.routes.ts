import { Router } from "express";
import multer from "multer";
import { authenticate, authorize } from "../../middleware/authenticate.js";
import { requireActiveManager } from "../managers/manager.middleware.js";
import { profileImageUpload } from "../users/image-upload.middleware.js";
import { deleteMyPackageById, getMyPackageById, getMyPackages, patchMyPackage, patchMyPackageAvailability, postMyPackage, uploadPackageImage } from "./package.controller.js";

const packageRouter = Router();
packageRouter.use(authenticate, authorize("CATERING_MANAGER"), requireActiveManager);
packageRouter.post("/images", (req, res, next) => {
  profileImageUpload.single("image")(req, res, error => {
    if (error instanceof multer.MulterError) {
      res.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({
        success: false,
        message: error.code === "LIMIT_FILE_SIZE" ? "Image must be 5 MB or smaller." : "Upload exactly one JPEG, PNG or WebP image.",
      });
      return;
    }
    if (error) { next(error); return; }
    next();
  });
}, uploadPackageImage);
packageRouter.get("/", getMyPackages);
packageRouter.post("/", postMyPackage);
packageRouter.get("/:id", getMyPackageById);
packageRouter.patch("/:id", patchMyPackage);
packageRouter.patch("/:id/availability", patchMyPackageAvailability);
packageRouter.delete("/:id", deleteMyPackageById);
export { packageRouter };
