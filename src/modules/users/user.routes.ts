import { Router } from "express";
import { authenticate } from "../../middleware/authenticate.js";
import { getMyProfile, updateMyProfile } from "./user.controller.js";

const userRouter = Router();

userRouter.use(authenticate);
userRouter.get("/me", getMyProfile);
userRouter.patch("/me", updateMyProfile);

export { userRouter };
