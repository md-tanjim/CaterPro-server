import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { ObjectId } from "mongodb";
import { createApp } from "../src/app.js";
import { createAuth } from "../src/config/auth.js";
import { closeDatabase, connectToDatabase, getDatabase } from "../src/config/db.js";
import { ensureCategoryIndexes } from "../src/modules/categories/category.service.js";
import { ensureManagerIndexes } from "../src/modules/managers/manager.service.js";
import { ensurePackageIndexes } from "../src/modules/packages/package.service.js";
import { ensureBookingIndexes } from "../src/modules/bookings/booking.service.js";

const password = "CaterPro_Booking_Test!2026";
const port = Number(process.env.PORT);
let server;
let admin;
let manager;
let customer;
let anotherCustomer;
let categoryId;
let packageId;

async function createAccount(name, email) {
  const agent = request.agent(server);
  const signup = await agent.post("/api/auth/sign-up/email").send({ name, email, password });
  expect(signup.status, "test account signup").toBe(200);
  const token = await agent.get("/api/auth/token").expect(200);
  return { agent, email, headers: { Authorization: `Bearer ${token.body.token}` } };
}

async function approveManager(account) {
  const applied = await request(server).post("/api/managers/apply").set(account.headers).send({
    businessName: "Booking Test Catering",
    description: "A catering business used for booking integration tests.",
    contactEmail: account.email,
    contactPhone: "+880 1712 345678",
    address: { city: "Chattogram", area: "Panchlaish", streetAddress: "Booking Test Road" },
  }).expect(201);
  await request(server).patch(`/api/managers/applications/${applied.body.application._id}/approve`)
    .set(admin.headers).expect(200);
}

const packagePayload = {
  name: "Booking Test Wedding Package",
  description: "A complete fixed-price catering package for wedding celebrations.",
  categoryId: "",
  imageUrl: "https://i.ibb.co/example/booking-package.jpg",
  pricePerPerson: 1250.5,
  minimumGuests: 50,
  additionalInformation: "Includes buffet setup and serving staff.",
  menuItems: [{
    name: "Chicken Roast",
    description: "Traditional roasted chicken served with aromatic rice.",
    foodCategory: "MAIN_COURSE",
    imageUrl: null,
  }],
};

const bookingPayload = (overrides = {}) => ({
  packageId,
  eventType: "WEDDING",
  eventDate: "2099-08-15",
  eventLocation: "Panchlaish, Chattogram",
  guestCount: 80,
  specialInstructions: "Please arrange a separate kids' seating area.",
  ...overrides,
});

describe("Customer Booking API", () => {
  beforeAll(async () => {
    await connectToDatabase();
    await getDatabase().dropDatabase();
    await ensureCategoryIndexes();
    await ensureManagerIndexes();
    await ensurePackageIndexes();
    await ensureBookingIndexes();

    server = createApp(createAuth()).listen(port);
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });

    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    customer = await createAccount("Booking Customer", `booking-customer-${suffix}@example.com`);
    anotherCustomer = await createAccount("Another Booking Customer", `booking-other-${suffix}@example.com`);
    admin = await createAccount("Booking Admin", `booking-admin-${suffix}@example.com`);
    manager = await createAccount("Booking Manager", `booking-manager-${suffix}@example.com`);
    await getDatabase().collection("user").updateOne({ email: admin.email }, { $set: { role: "ADMIN" } });

    const category = await request(server).post("/api/admin/categories").set(admin.headers).send({
      name: "Booking Test Category",
      description: "A category for customer booking integration tests.",
    }).expect(201);
    categoryId = category.body.category.id;
    await approveManager(manager);

    const created = await request(server).post("/api/manager/packages").set(manager.headers)
      .send({ ...packagePayload, categoryId }).expect(201);
    packageId = created.body.package.id;
  }, 30_000);

  afterAll(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    try { await getDatabase().dropDatabase(); }
    finally { await closeDatabase(); }
  }, 30_000);

  it("requires an authenticated Customer and rejects other roles", async () => {
    await request(server).post("/api/bookings").send(bookingPayload()).expect(401);
    await request(server).get("/api/bookings").expect(401);
    await request(server).post("/api/bookings").set(manager.headers).send(bookingPayload()).expect(403);
    await request(server).post("/api/bookings").set(admin.headers).send(bookingPayload()).expect(403);
    await request(server).get("/api/bookings").set(customer.headers).expect(200);
  });

  it("creates a booking using server-owned price and stores an immutable package snapshot", async () => {
    const created = await request(server).post("/api/bookings").set(customer.headers)
      .send({ ...bookingPayload(), pricePerPerson: 1, totalAmount: 1, managerId: new ObjectId().toString() })
      .expect(400);
    expect(created.body.success).toBe(false);

    const result = await request(server).post("/api/bookings").set(customer.headers)
      .send(bookingPayload()).expect(201);
    const booking = result.body.booking;
    expect(booking).toMatchObject({
      packageId,
      status: "PENDING",
      paymentStatus: "UNPAID",
      event: { type: "WEDDING", date: "2099-08-15", guestCount: 80 },
      pricing: { pricePerPerson: 1250.5, guestCount: 80, totalAmount: 100040, currency: "BDT" },
      packageSnapshot: {
        name: "Booking Test Wedding Package",
        pricePerPerson: 1250.5,
        minimumGuests: 50,
        category: { id: categoryId, name: "Booking Test Category" },
        manager: { businessName: "Booking Test Catering" },
      },
    });
    expect(booking.packageSnapshot.menuItems[0].name).toBe("Chicken Roast");
    expect(booking).not.toHaveProperty("customerId");
    expect(booking).not.toHaveProperty("managerId");

    await request(server).patch(`/api/manager/packages/${packageId}`).set(manager.headers)
      .send({
        name: "Changed Package Name",
        pricePerPerson: 2000,
        menuItems: [{ name: "Changed Menu", description: "A different dish for future package buyers.", foodCategory: "DESSERT" }],
      }).expect(200);

    const persisted = await request(server).get(`/api/bookings/${booking.id}`).set(customer.headers).expect(200);
    expect(persisted.body.booking.packageSnapshot).toMatchObject({
      name: "Booking Test Wedding Package",
      pricePerPerson: 1250.5,
      menuItems: [expect.objectContaining({ name: "Chicken Roast" })],
    });
    expect(persisted.body.booking.pricing.totalAmount).toBe(100040);
  });

  it("lists and reads only the signed-in customer's bookings", async () => {
    const list = await request(server).get("/api/bookings?page=1&limit=10").set(customer.headers).expect(200);
    expect(list.body.bookings.length).toBeGreaterThanOrEqual(1);
    expect(list.body.pagination).toMatchObject({ page: 1, limit: 10 });
    const bookingId = list.body.bookings[0].id;

    await request(server).get(`/api/bookings/${bookingId}`).set(anotherCustomer.headers).expect(404);
    const otherList = await request(server).get("/api/bookings").set(anotherCustomer.headers).expect(200);
    expect(otherList.body.bookings).toHaveLength(0);
    await request(server).get("/api/bookings/not-an-object-id").set(customer.headers).expect(400);
    await request(server).get(`/api/bookings/${new ObjectId()}`).set(customer.headers).expect(404);
  });

  it("allows cancellation only while the booking is pending", async () => {
    const created = await request(server).post("/api/bookings").set(customer.headers)
      .send(bookingPayload({ guestCount: 55 })).expect(201);
    const id = created.body.booking.id;
    const cancelled = await request(server).patch(`/api/bookings/${id}/cancel`).set(customer.headers).expect(200);
    expect(cancelled.body.booking).toMatchObject({ status: "CANCELLED", paymentStatus: "UNPAID" });
    expect(cancelled.body.booking.cancelledAt).toBeTruthy();
    await request(server).patch(`/api/bookings/${id}/cancel`).set(customer.headers).expect(409);

    const confirmed = await request(server).post("/api/bookings").set(customer.headers)
      .send(bookingPayload({ guestCount: 56 })).expect(201);
    await getDatabase().collection("bookings").updateOne(
      { _id: new ObjectId(confirmed.body.booking.id) }, { $set: { status: "CONFIRMED" } },
    );
    await request(server).patch(`/api/bookings/${confirmed.body.booking.id}/cancel`)
      .set(customer.headers).expect(409);
  });

  it("validates event details, minimum guests and current package visibility", async () => {
    await request(server).post("/api/bookings").set(customer.headers)
      .send(bookingPayload({ guestCount: 49 })).expect(409);
    await request(server).post("/api/bookings").set(customer.headers)
      .send(bookingPayload({ eventDate: "2000-01-01" })).expect(400);
    await request(server).post("/api/bookings").set(customer.headers)
      .send(bookingPayload({ eventDate: "2099-02-31" })).expect(400);
    await request(server).post("/api/bookings").set(customer.headers)
      .send(bookingPayload({ eventLocation: "abc" })).expect(400);
    await request(server).post("/api/bookings").set(customer.headers)
      .send(bookingPayload({ guestCount: 10.5 })).expect(400);

    await getDatabase().collection("packages").updateOne(
      { _id: new ObjectId(packageId) }, { $set: { status: "INACTIVE" } },
    );
    await request(server).post("/api/bookings").set(customer.headers)
      .send(bookingPayload()).expect(422);
  });
});
