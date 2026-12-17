import { Router } from "express";
import multer from "multer";
import { authenticate } from "../../middleware/authenticate.js";
import { getMyProfile, updateMyProfile } from "./user.controller.js";
import { uploadMyProfileImage } from "./image-upload.controller.js";
import { profileImageUpload } from "./image-upload.middleware.js";

const userRouter = Router();

userRouter.use(authenticate);
userRouter.get("/me", getMyProfile);
userRouter.patch("/me", updateMyProfile);
userRouter.post("/me/image", (req, res, next) => {
  profileImageUpload.single("image")(req, res, (error) => {
    if (error instanceof multer.MulterError) {
      const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      res.status(status).json({
        success: false,
        message: error.code === "LIMIT_FILE_SIZE"
          ? "Image must be 5 MB or smaller."
          : "Upload exactly one image file.",
      });
      return;
    }

    if (error) {
      next(error);
      return;
    }

    next();
  });
}, uploadMyProfileImage);

export { userRouter };
