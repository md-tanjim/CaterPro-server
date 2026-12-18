import { Router } from "express";
import { authenticate, authorize } from "../../middleware/authenticate.js";
import { getCustomerBookingById, getCustomerBookings, patchCancelCustomerBooking, postCustomerBooking } from "./booking.controller.js";

const bookingRouter = Router();
bookingRouter.use(authenticate, authorize("CUSTOMER"));
bookingRouter.get("/", getCustomerBookings);
bookingRouter.post("/", postCustomerBooking);
bookingRouter.get("/:id", getCustomerBookingById);
bookingRouter.patch("/:id/cancel", patchCancelCustomerBooking);

export { bookingRouter };
