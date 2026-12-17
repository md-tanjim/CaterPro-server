import { Router } from "express";
import { getFeaturedPackages, getPublicPackageDetails, getPublicPackageList } from "./public-package.controller.js";

const publicPackageRouter = Router();

publicPackageRouter.get("/", getPublicPackageList);
publicPackageRouter.get("/featured", getFeaturedPackages);
publicPackageRouter.get("/:id", getPublicPackageDetails);

export { publicPackageRouter };
