import { z } from "zod";

const eventDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid event date.")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, "Choose a valid calendar date.")
  .refine((value) => value > new Date().toISOString().slice(0, 10), "Event date must be in the future.");

export const createBookingSchema = z.object({
  packageId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid package ID."),
  eventType: z.enum(["WEDDING", "BIRTHDAY", "CORPORATE", "FAMILY_GATHERING", "OTHER"]),
  eventDate: eventDateSchema,
  eventLocation: z.string().trim().min(5).max(300),
  guestCount: z.number().int().positive().max(100_000),
  specialInstructions: z.string().trim().max(1000).nullable().optional(),
}).strict();

export const bookingListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  status: z.enum(["PENDING", "CONFIRMED", "REJECTED", "CANCELLED", "PREPARATION", "IN_PROGRESS", "COMPLETED"]).optional(),
}).strict();

export type CreateBookingInput = z.infer<typeof createBookingSchema>;
export type BookingListQuery = z.infer<typeof bookingListQuerySchema>;
