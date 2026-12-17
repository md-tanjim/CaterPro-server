import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { ObjectId } from "mongodb";
import { createApp } from "../src/app.js";
import { authenticate, authorize } from "../src/middleware/authenticate.js";
import { requireActiveManager } from "../src/modules/managers/manager.middleware.js";
import { createAuth } from "../src/config/auth.js";
import { closeDatabase, connectToDatabase, getDatabase } from "../src/config/db.js";
import { ensureManagerIndexes } from "../src/modules/managers/manager.service.js";

const testPassword = "CaterPro_Test_Only!2026";
const testPort = Number(process.env.PORT);
let server;
let customer;
let secondCustomer;
let admin;
let approvedApplicationId;
let rejectedApplicationId;

const validApplication = (email, businessName) => ({
  businessName,
  description: "A temporary integration-test catering business profile for the CaterPro API.",
  contactEmail: email,
  contactPhone: "+880 1712 345678",
  address: {
    city: "Chattogram",
    area: "Panchlaish",
    streetAddress: "Test Road, Building 10",
  },
});

async function createAccount(name, email) {
  const agent = request.agent(server);
  const signup = await agent.post("/api/auth/sign-up/email").send({
    name,
    email,
    password: testPassword,
    // Deliberately attempt privilege escalation; BetterAuth must ignore this client field.
    role: "ADMIN",
  });
  expect(signup.status, "test account signup").toBe(200);

  const tokenResponse = await agent.get("/api/auth/token");
  expect(tokenResponse.status, "test account JWT issuance").toBe(200);
  expect(tokenResponse.body.token).toBeTypeOf("string");

  return {
    agent,
    email,
    token: tokenResponse.body.token,
    headers: { Authorization: `Bearer ${tokenResponse.body.token}` },
  };
}

describe("Manager application and Admin review API", () => {
  beforeAll(async () => {
    await connectToDatabase();
    // setup.js assigns a unique caterpro_test_<pid> database, never the dev DB.
    await getDatabase().dropDatabase();
    await ensureManagerIndexes();

    const auth = createAuth();
    const app = createApp(auth);

    // Test-only route proves the reusable manager guard blocks suspended accounts.
    app.get(
      "/__test/manager-operation",
      authenticate,
      authorize("CATERING_MANAGER"),
      requireActiveManager,
      (_req, res) => res.status(200).json({ success: true }),
    );

    server = app.listen(testPort);
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });

    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    customer = await createAccount("CaterPro Test Customer", `customer-${suffix}@example.com`);
    secondCustomer = await createAccount("CaterPro Rejection Customer", `reject-${suffix}@example.com`);
    admin = await createAccount("CaterPro Test Admin", `admin-${suffix}@example.com`);

    const adminUser = await getDatabase().collection("user").findOne({ email: admin.email });
    expect(adminUser?._id).toBeTruthy();
    await getDatabase().collection("user").updateOne(
      { _id: new ObjectId(adminUser._id) },
      { $set: { role: "ADMIN" } },
    );
  }, 30_000);

  afterAll(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    // Drop only the dedicated test database, then release its connection.
    try {
      await getDatabase().dropDatabase();
    } finally {
      await closeDatabase();
    }
  }, 30_000);

  it("serves health and rejects unauthenticated protected requests", async () => {
    await request(server).get("/api/health").expect(200);
    await request(server).get("/api/me").expect(401);
    await request(server).get("/api/managers/applications").expect(401);
  });

  it("creates Customers with the server-controlled CUSTOMER role", async () => {
    const response = await request(server).get("/api/me").set(customer.headers).expect(200);
    expect(response.body.user.role).toBe("CUSTOMER");
    expect(response.body.user.role).not.toBe("ADMIN");
  });

  it("retrieves and updates only the signed-in user's permitted profile fields", async () => {
    const initial = await request(server)
      .get("/api/users/me")
      .set(customer.headers)
      .expect(200);

    expect(initial.body.profile.email).toBe(customer.email);
    expect(initial.body.profile.role).toBe("CUSTOMER");

    const updated = await request(server)
      .patch("/api/users/me")
      .set(customer.headers)
      .send({
        name: "Updated Test Customer",
        image: "https://example.com/caterpro-test-avatar.png",
      })
      .expect(200);

    expect(updated.body.profile.name).toBe("Updated Test Customer");
    expect(updated.body.profile.image).toBe("https://example.com/caterpro-test-avatar.png");
    expect(updated.body.profile.email).toBe(customer.email);
    expect(updated.body.profile.role).toBe("CUSTOMER");

    const me = await request(server).get("/api/me").set(customer.headers).expect(200);
    expect(me.body.user.name).toBe("Updated Test Customer");
    expect(me.body.user.role).toBe("CUSTOMER");
  });

  it("rejects profile updates containing protected fields or invalid values", async () => {
    await request(server)
      .patch("/api/users/me")
      .set(customer.headers)
      .send({ role: "ADMIN" })
      .expect(400);

    await request(server)
      .patch("/api/users/me")
      .set(customer.headers)
      .send({ email: "changed@example.com" })
      .expect(400);

    await request(server)
      .patch("/api/users/me")
      .set(customer.headers)
      .send({})
      .expect(400);

    await request(server)
      .patch("/api/users/me")
      .set(customer.headers)
      .send({ name: "x" })
      .expect(400);

    await request(server)
      .get("/api/users/me")
      .expect(401);

    await request(server)
      .patch("/api/users/me")
      .send({ name: "Unauthenticated Update" })
      .expect(401);
  });

  it("protects the profile image upload endpoint and validates image files", async () => {
    await request(server)
      .post("/api/users/me/image")
      .expect(401);

    await request(server)
      .post("/api/users/me/image")
      .set(customer.headers)
      .expect(400);

    await request(server)
      .post("/api/users/me/image")
      .set(customer.headers)
      .attach("image", Buffer.from("not-an-image"), {
        filename: "fake.jpg",
        contentType: "image/jpeg",
      })
      .expect(400);

    await request(server)
      .post("/api/users/me/image")
      .set(customer.headers)
      .attach("image", Buffer.from("not-an-image"), {
        filename: "fake.gif",
        contentType: "image/gif",
      })
      .expect(400);

    await request(server)
      .post("/api/users/me/image")
      .set(customer.headers)
      .attach("image", Buffer.alloc(5 * 1024 * 1024 + 1, 0), {
        filename: "oversized.png",
        contentType: "image/png",
      })
      .expect(413);
  });

  it("allows a Customer to apply and prevents duplicate pending applications", async () => {
    const response = await request(server)
      .post("/api/managers/apply")
      .set(customer.headers)
      .send(validApplication(customer.email, "Automated Approval Test Catering"))
      .expect(201);

    expect(response.body.application.status).toBe("PENDING");
    approvedApplicationId = response.body.application._id;

    // Pending applicants are Customers, not active Catering Managers.
    await request(server)
      .get("/__test/manager-operation")
      .set(customer.headers)
      .expect(403);

    const pendingEdit = await request(server)
      .patch("/api/managers/me")
      .set(customer.headers)
      .send({ businessName: "Updated Pending Catering Business" })
      .expect(200);
    expect(pendingEdit.body.application.businessName).toBe("Updated Pending Catering Business");
    expect(pendingEdit.body.application.status).toBe("PENDING");

    await request(server)
      .patch("/api/managers/me")
      .set(customer.headers)
      .send({})
      .expect(400);
    await request(server)
      .patch("/api/managers/me")
      .set(customer.headers)
      .send({ contactEmail: "not-an-email" })
      .expect(400);
    await request(server)
      .patch("/api/managers/me")
      .set(customer.headers)
      .send({ userId: new ObjectId().toString() })
      .expect(400);
    await request(server)
      .patch("/api/managers/me")
      .send({ businessName: "Unauthenticated Edit" })
      .expect(401);

    await request(server)
      .post("/api/managers/apply")
      .set(customer.headers)
      .send(validApplication(customer.email, "Duplicate Application"))
      .expect(409);

    await request(server)
      .get("/api/managers/applications")
      .set(customer.headers)
      .expect(403);
  });

  it("lets Admin list and approve applications, promoting the applicant's live role", async () => {
    const list = await request(server)
      .get("/api/managers/applications?status=PENDING&page=1&limit=20")
      .set(admin.headers)
      .expect(200);

    expect(list.body.applications.some((item) => item._id === approvedApplicationId)).toBe(true);

    const approval = await request(server)
      .patch(`/api/managers/applications/${approvedApplicationId}/approve`)
      .set(admin.headers)
      .expect(200);

    expect(approval.body.application.status).toBe("APPROVED");

    const me = await request(server).get("/api/me").set(customer.headers).expect(200);
    expect(me.body.user.role).toBe("CATERING_MANAGER");

    await request(server)
      .patch("/api/managers/me")
      .set(customer.headers)
      .send({ businessName: "Attempted Approved Profile Edit" })
      .expect(403);

    await request(server)
      .patch(`/api/managers/applications/${approvedApplicationId}/approve`)
      .set(admin.headers)
      .expect(409);
  });


  it("suspends and reactivates an approved manager with audited status transitions", async () => {
    await request(server)
      .get("/__test/manager-operation")
      .set(customer.headers)
      .expect(200);

    const suspensionReason = "Repeated service-quality violations confirmed by Admin review.";
    const suspended = await request(server)
      .patch(`/api/managers/applications/${approvedApplicationId}/status`)
      .set(admin.headers)
      .send({ status: "SUSPENDED", reason: suspensionReason })
      .expect(200);

    expect(suspended.body.application.status).toBe("SUSPENDED");
    expect(suspended.body.application.statusAudit).toHaveLength(1);
    expect(suspended.body.application.statusAudit[0]).toMatchObject({
      changedBy: expect.any(String),
      previousStatus: "APPROVED",
      newStatus: "SUSPENDED",
      reason: suspensionReason,
    });
    expect(suspended.body.application.statusAudit[0].changedAt).toBeTruthy();
    expect(suspended.body.application.review.reviewedBy).toBeTruthy();

    const currentUser = await request(server).get("/api/me").set(customer.headers).expect(200);
    expect(currentUser.body.user.role).toBe("CATERING_MANAGER");

    const ownApplication = await request(server)
      .get("/api/managers/me")
      .set(customer.headers)
      .expect(200);
    expect(ownApplication.body.application.status).toBe("SUSPENDED");

    await request(server)
      .get("/__test/manager-operation")
      .set(customer.headers)
      .expect(403);

    await request(server)
      .patch(`/api/managers/applications/${approvedApplicationId}/status`)
      .set(admin.headers)
      .send({ status: "SUSPENDED", reason: suspensionReason })
      .expect(409);

    await request(server)
      .patch(`/api/managers/applications/${approvedApplicationId}/status`)
      .set(customer.headers)
      .send({ status: "APPROVED", reason: "Attempted unauthorized reactivation." })
      .expect(403);

    await request(server)
      .patch(`/api/managers/applications/${approvedApplicationId}/status`)
      .set(admin.headers)
      .send({ status: "PENDING", reason: "Invalid transition attempt." })
      .expect(400);

    await request(server)
      .patch("/api/managers/applications/not-an-object-id/status")
      .set(admin.headers)
      .send({ status: "APPROVED", reason: "Invalid identifier test." })
      .expect(400);

    const reactivationReason = "Suspension requirements have been satisfied and verified.";
    const reactivated = await request(server)
      .patch(`/api/managers/applications/${approvedApplicationId}/status`)
      .set(admin.headers)
      .send({ status: "APPROVED", reason: reactivationReason })
      .expect(200);

    expect(reactivated.body.application.status).toBe("APPROVED");
    expect(reactivated.body.application.statusAudit).toHaveLength(2);
    expect(reactivated.body.application.statusAudit[0].reason).toBe(suspensionReason);
    expect(reactivated.body.application.statusAudit[1]).toMatchObject({
      previousStatus: "SUSPENDED",
      newStatus: "APPROVED",
      reason: reactivationReason,
    });

    await request(server)
      .get("/__test/manager-operation")
      .set(customer.headers)
      .expect(200);
  });

  it("rejects an application without promoting the applicant and exposes the reason", async () => {
    const application = await request(server)
      .post("/api/managers/apply")
      .set(secondCustomer.headers)
      .send(validApplication(secondCustomer.email, "Automated Rejection Test Catering"))
      .expect(201);

    rejectedApplicationId = application.body.application._id;
    const rejectionReason = "The submitted test profile does not meet the platform requirements.";

    const rejection = await request(server)
      .patch(`/api/managers/applications/${rejectedApplicationId}/reject`)
      .set(admin.headers)
      .send({ rejectionReason })
      .expect(200);

    expect(rejection.body.application.status).toBe("REJECTED");
    expect(rejection.body.application.review.rejectionReason).toBe(rejectionReason);

    const me = await request(server).get("/api/me").set(secondCustomer.headers).expect(200);
    expect(me.body.user.role).toBe("CUSTOMER");

    const ownApplication = await request(server)
      .get("/api/managers/me")
      .set(secondCustomer.headers)
      .expect(200);

    expect(ownApplication.body.application.status).toBe("REJECTED");
    expect(ownApplication.body.application.review.rejectionReason).toBe(rejectionReason);

    // Rejected applicants also remain Customers and cannot enter manager operations.
    await request(server)
      .get("/__test/manager-operation")
      .set(secondCustomer.headers)
      .expect(403);

    await request(server)
      .patch(`/api/managers/applications/${rejectedApplicationId}/reject`)
      .set(admin.headers)
      .send({ rejectionReason })
      .expect(409);

    const corrected = await request(server)
      .patch("/api/managers/me")
      .set(secondCustomer.headers)
      .send({
        businessName: "Corrected Catering Business",
        contactPhone: "+880 1812 987654",
      })
      .expect(200);
    expect(corrected.body.application.status).toBe("PENDING");
    expect(corrected.body.application.businessName).toBe("Corrected Catering Business");
    expect(corrected.body.application.contactPhone).toBe("+880 1812 987654");
    expect(corrected.body.application.review.rejectionReason).toBeNull();
    expect(corrected.body.application.review.reviewedAt).toBeNull();

  });

  it("rejects invalid review reasons, filters, IDs and unauthorized Admin actions", async () => {
    await request(server)
      .patch(`/api/managers/applications/${rejectedApplicationId}/reject`)
      .set(admin.headers)
      .send({ rejectionReason: "short" })
      .expect(400);

    await request(server)
      .get("/api/managers/applications?status=INVALID&page=0&limit=500")
      .set(admin.headers)
      .expect(400);

    await request(server)
      .patch("/api/managers/applications/not-an-object-id/approve")
      .set(admin.headers)
      .expect(400);

    await request(server)
      .patch(`/api/managers/applications/${rejectedApplicationId}/approve`)
      .set(customer.headers)
      .expect(403);
  });

  it("allows Admins to list, filter, search, paginate and inspect users safely", async () => {
    const list = await request(server)
      .get("/api/admin/users?page=1&limit=2")
      .set(admin.headers)
      .expect(200);

    expect(list.body.users).toHaveLength(2);
    expect(list.body.pagination).toMatchObject({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
    });
    expect(list.body.users[0]).not.toHaveProperty("password");
    expect(list.body.users[0]).not.toHaveProperty("emailVerified");

    const customers = await request(server)
      .get("/api/admin/users?role=CUSTOMER")
      .set(admin.headers)
      .expect(200);
    expect(customers.body.users.every((user) => user.role === "CUSTOMER")).toBe(true);
    expect(customers.body.pagination.total).toBe(1);

    const searched = await request(server)
      .get("/api/admin/users?search=Updated%20Test%20Customer")
      .set(admin.headers)
      .expect(200);
    expect(searched.body.users).toHaveLength(1);
    expect(searched.body.users[0].email).toBe(customer.email);

    // Regex metacharacters must be treated as literal search text, not executable patterns.
    const literalSearch = await request(server)
      .get("/api/admin/users?search=.*")
      .set(admin.headers)
      .expect(200);
    expect(literalSearch.body.pagination.total).toBe(0);

    const detail = await request(server)
      .get(`/api/admin/users/${searched.body.users[0].id}`)
      .set(admin.headers)
      .expect(200);
    expect(detail.body.user).toMatchObject({
      id: searched.body.users[0].id,
      name: "Updated Test Customer",
      email: customer.email,
      role: "CATERING_MANAGER",
    });
    expect(detail.body.user).not.toHaveProperty("password");
    expect(detail.body.user).not.toHaveProperty("sessions");
  });


  it("allows Admin to promote a Customer to Admin but prevents arbitrary role changes", async () => {
    const secondUser = await getDatabase().collection("user").findOne({ email: secondCustomer.email });
    const adminUser = await getDatabase().collection("user").findOne({ email: admin.email });
    expect(secondUser?._id).toBeTruthy();
    expect(adminUser?._id).toBeTruthy();

    // A Customer cannot be assigned the manager role directly.
    await request(server)
      .patch(`/api/admin/users/${secondUser._id}/role`)
      .set(admin.headers)
      .send({ role: "CATERING_MANAGER" })
      .expect(400);

    const promoted = await request(server)
      .patch(`/api/admin/users/${secondUser._id}/role`)
      .set(admin.headers)
      .send({ role: "ADMIN" })
      .expect(200);

    expect(promoted.body.user.role).toBe("ADMIN");
    expect(promoted.body.user).not.toHaveProperty("password");

    const liveUser = await request(server)
      .get("/api/me")
      .set(secondCustomer.headers)
      .expect(200);
    expect(liveUser.body.user.role).toBe("ADMIN");

    // Existing Admin accounts cannot be demoted through this endpoint.
    await request(server)
      .patch(`/api/admin/users/${adminUser._id}/role`)
      .set(admin.headers)
      .send({ role: "CUSTOMER" })
      .expect(400);
  });

  it("handles simultaneous first-time manager applications without duplicate records or server errors", async () => {
    const suffix = `race-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const raceCustomer = await createAccount("CaterPro Concurrent Applicant", `${suffix}@example.com`);
    const payload = validApplication(raceCustomer.email, "Concurrent Submission Catering");

    const responses = await Promise.all([
      request(server).post("/api/managers/apply").set(raceCustomer.headers).send(payload),
      request(server).post("/api/managers/apply").set(raceCustomer.headers).send(payload),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);

    const records = await getDatabase()
      .collection("managers")
      .find({ userId: new ObjectId((await getDatabase().collection("user").findOne({ email: raceCustomer.email }))._id) })
      .toArray();

    expect(records).toHaveLength(1);
    expect(records[0].status).toBe("PENDING");
  });

  it("rejects unauthorized, invalid and missing Admin user requests", async () => {
    await request(server).get("/api/admin/users").expect(401);
    await request(server)
      .get("/api/admin/users")
      .set(customer.headers)
      .expect(403);
    await request(server)
      .get("/api/admin/users?role=ROOT&page=0&limit=101")
      .set(admin.headers)
      .expect(400);
    await request(server)
      .get("/api/admin/users/not-an-object-id")
      .set(admin.headers)
      .expect(400);
    await request(server)
      .get(`/api/admin/users/${new ObjectId().toString()}`)
      .set(admin.headers)
      .expect(404);
  });
});
