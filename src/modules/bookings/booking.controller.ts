import { ObjectId } from "mongodb";
import type { Request, Response } from "express";
import { BookingError, cancelCustomerBooking, createCustomerBooking, getCustomerBooking, listCustomerBookings } from "./booking.service.js";
import { bookingListQuerySchema, createBookingSchema } from "./booking.validation.js";

function parseBookingId(value: unknown): ObjectId | null {
  return typeof value === "string" && ObjectId.isValid(value) ? new ObjectId(value) : null;
}

function sendBookingError(error: unknown, res: Response): boolean {
  if (!(error instanceof BookingError)) return false;
  const status = error.code === "BOOKING_NOT_FOUND" ? 404
    : error.code === "BOOKING_NOT_CANCELLABLE" || error.code === "GUEST_COUNT_BELOW_MINIMUM" ? 409
      : 422;
  res.status(status).json({ success: false, message: error.message, code: error.code });
  return true;
}

export async function postCustomerBooking(req: Request, res: Response): Promise<void> {
  const parsed = createBookingSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: "Check the booking details and try again.", errors: parsed.error.flatten() });
    return;
  }
  try {
    const booking = await createCustomerBooking(req.authUser!.id, parsed.data);
    res.status(201).json({ success: true, message: "Booking request submitted.", booking });
  } catch (error) {
    if (!sendBookingError(error, res)) throw error;
  }
}

export async function getCustomerBookings(req: Request, res: Response): Promise<void> {
  const parsed = bookingListQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ success: false, message: "Invalid booking filters.", errors: parsed.error.flatten() });
    return;
  }
  res.status(200).json({ success: true, ...(await listCustomerBookings(req.authUser!.id, parsed.data)) });
}

export async function getCustomerBookingById(req: Request, res: Response): Promise<void> {
  const id = parseBookingId(req.params.id);
  if (!id) { res.status(400).json({ success: false, message: "Invalid booking ID." }); return; }
  const booking = await getCustomerBooking(req.authUser!.id, id);
  if (!booking) { res.status(404).json({ success: false, message: "Booking not found." }); return; }
  res.status(200).json({ success: true, booking });
}

export async function patchCancelCustomerBooking(req: Request, res: Response): Promise<void> {
  const id = parseBookingId(req.params.id);
  if (!id) { res.status(400).json({ success: false, message: "Invalid booking ID." }); return; }
  try {
    const booking = await cancelCustomerBooking(req.authUser!.id, id);
    res.status(200).json({ success: true, message: "Booking cancelled.", booking });
  } catch (error) {
    if (!sendBookingError(error, res)) throw error;
  }
}
