import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { ObjectId } from "mongodb";
import { createApp } from "../src/app.js";
import { createAuth } from "../src/config/auth.js";
import { closeDatabase, connectToDatabase, getDatabase } from "../src/config/db.js";
import { ensureCategoryIndexes } from "../src/modules/categories/category.service.js";
import { ensureManagerIndexes } from "../src/modules/managers/manager.service.js";
import { ensurePackageIndexes } from "../src/modules/packages/package.service.js";

const password = "CaterPro_Package_Test!2026";
const port = Number(process.env.PORT);
let server;
let admin;
let manager;
let secondManager;
let customer;
let categoryId;

const applicationPayload = (email, businessName) => ({
  businessName,
  description: "A temporary integration-test catering business for package workflow verification.",
  contactEmail: email,
  contactPhone: "+880 1712 345678",
  address: { city: "Chattogram", area: "Panchlaish", streetAddress: "Package Test Road" },
});

const packagePayload = (overrides = {}) => ({
  name: "Wedding Celebration Package",
  description: "A complete catering package for wedding celebrations and family events.",
  categoryId,
  imageUrl: "https://i.ibb.co/example/package-cover.jpg",
  pricePerPerson: 1250.5,
  minimumGuests: 50,
  additionalInformation: "Includes buffet setup and serving staff.",
  menuItems: [{
    name: "Chicken Roast",
    description: "Traditional roasted chicken with aromatic rice and spices.",
    foodCategory: "MAIN_COURSE",
    imageUrl: null,
  }],
  ...overrides,
});

async function createAccount(name, email) {
  const agent = request.agent(server);
  const signup = await agent.post("/api/auth/sign-up/email").send({ name, email, password });
  expect(signup.status, "test account signup").toBe(200);
  const token = await agent.get("/api/auth/token").expect(200);
  return { agent, email, headers: { Authorization: `Bearer ${token.body.token}` } };
}

async function approveManager(account, businessName) {
  const applied = await request(server).post("/api/managers/apply")
    .set(account.headers).send(applicationPayload(account.email, businessName)).expect(201);
  const approved = await request(server).patch(`/api/managers/applications/${applied.body.application._id}/approve`)
    .set(admin.headers).expect(200);
  expect(approved.body.application.status).toBe("APPROVED");
}

describe("Manager Package API", () => {
  beforeAll(async () => {
    await connectToDatabase();
    await getDatabase().dropDatabase();
    await ensureCategoryIndexes();
    await ensureManagerIndexes();
    await ensurePackageIndexes();

    server = createApp(createAuth()).listen(port);
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });

    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    customer = await createAccount("Package Test Customer", `package-customer-${suffix}@example.com`);
    admin = await createAccount("Package Test Admin", `package-admin-${suffix}@example.com`);
    manager = await createAccount("Package Test Manager", `package-manager-${suffix}@example.com`);
    secondManager = await createAccount("Package Test Second Manager", `package-manager-2-${suffix}@example.com`);

    await getDatabase().collection("user").updateOne({ email: admin.email }, { $set: { role: "ADMIN" } });
    const category = await request(server).post("/api/admin/categories").set(admin.headers).send({
      name: "Package Test Catering",
      description: "A temporary category used by automated package API integration tests.",
      imageUrl: "https://example.com/package-test-category.jpg",
    }).expect(201);
    categoryId = category.body.category.id;

    await approveManager(manager, "Package Test Catering One");
    await approveManager(secondManager, "Package Test Catering Two");
  }, 30_000);

  afterAll(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    try { await getDatabase().dropDatabase(); }
    finally { await closeDatabase(); }
  }, 30_000);

  it("requires an authenticated, approved Catering Manager", async () => {
    await request(server).get("/api/manager/packages").expect(401);
    await request(server).get("/api/manager/packages").set(customer.headers).expect(403);
    await request(server).get("/api/manager/packages").set(manager.headers).expect(200);
  });

  it("creates, lists, reads and updates a manager-owned package with embedded menu items", async () => {
    const created = await request(server).post("/api/manager/packages")
      .set(manager.headers).send(packagePayload()).expect(201);
    const item = created.body.package;
    expect(item).toMatchObject({
      name: "Wedding Celebration Package",
      categoryId,
      pricePerPerson: 1250.5,
      minimumGuests: 50,
      status: "ACTIVE",
    });
    expect(item.menuItems).toHaveLength(1);
    expect(item.menuItems[0]).toMatchObject({ name: "Chicken Roast", foodCategory: "MAIN_COURSE" });
    expect(item).not.toHaveProperty("managerId");

    const list = await request(server).get("/api/manager/packages").set(manager.headers).expect(200);
    expect(list.body.packages.some(pkg => pkg.id === item.id)).toBe(true);

    const detail = await request(server).get(`/api/manager/packages/${item.id}`)
      .set(manager.headers).expect(200);
    expect(detail.body.package.id).toBe(item.id);

    const updated = await request(server).patch(`/api/manager/packages/${item.id}`)
      .set(manager.headers).send({
        name: "Updated Wedding Celebration Package",
        pricePerPerson: 1399,
        menuItems: [{
          name: "Beef Tehari",
          description: "Fragrant beef tehari prepared with basmati rice and spices.",
          foodCategory: "MAIN_COURSE",
        }],
      }).expect(200);
    expect(updated.body.package).toMatchObject({
      name: "Updated Wedding Celebration Package",
      pricePerPerson: 1399,
    });
    expect(updated.body.package.menuItems).toHaveLength(1);
    expect(updated.body.package.menuItems[0].name).toBe("Beef Tehari");

    await request(server).patch(`/api/manager/packages/${item.id}`)
      .set(manager.headers).send({ managerId: new ObjectId().toString() }).expect(400);
    await request(server).patch("/api/manager/packages/not-an-object-id")
      .set(manager.headers).send({ name: "Invalid ID Update" }).expect(400);
    await request(server).get(`/api/manager/packages/${new ObjectId()}`)
      .set(manager.headers).expect(404);
  });

  it("isolates package records between managers", async () => {
    const created = await request(server).post("/api/manager/packages")
      .set(manager.headers).send(packagePayload({ name: "Private Manager One Package" })).expect(201);
    await request(server).get(`/api/manager/packages/${created.body.package.id}`)
      .set(secondManager.headers).expect(404);
    await request(server).patch(`/api/manager/packages/${created.body.package.id}`)
      .set(secondManager.headers).send({ name: "Unauthorized Edit Attempt" }).expect(404);
    await request(server).delete(`/api/manager/packages/${created.body.package.id}`)
      .set(secondManager.headers).expect(404);
    const otherList = await request(server).get("/api/manager/packages").set(secondManager.headers).expect(200);
    expect(otherList.body.packages.some(pkg => pkg.id === created.body.package.id)).toBe(false);
  });

  it("changes availability and rejects invalid status transitions", async () => {
    const created = await request(server).post("/api/manager/packages")
      .set(manager.headers).send(packagePayload({ name: "Availability Test Package" })).expect(201);
    const id = created.body.package.id;
    await request(server).patch(`/api/manager/packages/${id}/availability`)
      .set(manager.headers).send({ status: "INACTIVE" }).expect(200)
      .expect(({ body }) => expect(body.package.status).toBe("INACTIVE"));
    await request(server).patch(`/api/manager/packages/${id}/availability`)
      .set(manager.headers).send({ status: "ACTIVE" }).expect(200)
      .expect(({ body }) => expect(body.package.status).toBe("ACTIVE"));
    await request(server).patch(`/api/manager/packages/${id}/availability`)
      .set(manager.headers).send({ status: "ARCHIVED" }).expect(400);
  });

  it("rejects packages assigned to inactive or missing categories", async () => {
    const inactive = await request(server).post("/api/admin/categories").set(admin.headers).send({
      name: "Inactive Package Category",
      description: "A category intentionally deactivated for package validation testing.",
    }).expect(201);
    await request(server).delete(`/api/admin/categories/${inactive.body.category.id}`)
      .set(admin.headers).expect(200);
    await request(server).post("/api/manager/packages").set(manager.headers)
      .send(packagePayload({ categoryId: inactive.body.category.id })).expect(409);
    await request(server).post("/api/manager/packages").set(manager.headers)
      .send(packagePayload({ categoryId: new ObjectId().toString() })).expect(409);
  });

  it("permanently deletes packages without booking history and archives referenced packages", async () => {
    const removable = await request(server).post("/api/manager/packages")
      .set(manager.headers).send(packagePayload({ name: "Package Safe To Delete" })).expect(201);
    await request(server).delete(`/api/manager/packages/${removable.body.package.id}`)
      .set(manager.headers).expect(200)
      .expect(({ body }) => expect(body.action).toBe("DELETED"));
    await request(server).get(`/api/manager/packages/${removable.body.package.id}`)
      .set(manager.headers).expect(404);

    const preserved = await request(server).post("/api/manager/packages")
      .set(manager.headers).send(packagePayload({ name: "Package With Booking History" })).expect(201);
    await getDatabase().collection("bookings").insertOne({
      _id: new ObjectId(),
      packageId: new ObjectId(preserved.body.package.id),
      createdAt: new Date(),
    });
    await request(server).delete(`/api/manager/packages/${preserved.body.package.id}`)
      .set(manager.headers).expect(200)
      .expect(({ body }) => {
        expect(body.action).toBe("ARCHIVED");
        expect(body.package.status).toBe("ARCHIVED");
      });
    await request(server).patch(`/api/manager/packages/${preserved.body.package.id}/availability`)
      .set(manager.headers).send({ status: "ACTIVE" }).expect(409);
    await request(server).patch(`/api/manager/packages/${preserved.body.package.id}`)
      .set(manager.headers).send({ name: "Should Not Edit Archived Package" }).expect(409);
  });

  it("serves public package search, filters, sorting and pagination without authentication", async () => {
    const first = await request(server).post("/api/manager/packages").set(manager.headers)
      .send(packagePayload({ name: "Public Discovery Alpha", pricePerPerson: 800 })).expect(201);
    const second = await request(server).post("/api/manager/packages").set(manager.headers)
      .send(packagePayload({ name: "Public Discovery Beta", pricePerPerson: 1200 })).expect(201);
    await request(server).post("/api/manager/packages").set(manager.headers)
      .send(packagePayload({ name: "Private Search Excluded", pricePerPerson: 1600 })).expect(201);

    const all = await request(server).get("/api/packages").expect(200);
    expect(all.body.success).toBe(true);
    expect(all.body.packages.length).toBeGreaterThanOrEqual(3);
    expect(all.body.pagination).toMatchObject({ page: 1, limit: 9 });

    const search = await request(server).get("/api/packages?q=public%20discovery").expect(200);
    expect(search.body.packages.map(pkg => pkg.name)).toEqual(
      expect.arrayContaining(["Public Discovery Alpha", "Public Discovery Beta"]),
    );
    expect(search.body.pagination.total).toBe(2);

    const filtered = await request(server)
      .get(`/api/packages?categoryId=${categoryId}&minPrice=900&maxPrice=1300`).expect(200);
    expect(filtered.body.packages.map(pkg => pkg.id)).toContain(second.body.package.id);
    expect(filtered.body.packages.map(pkg => pkg.id)).not.toContain(first.body.package.id);

    const ascending = await request(server).get("/api/packages?q=public%20discovery&sort=price_asc").expect(200);
    expect(ascending.body.packages.map(pkg => pkg.pricePerPerson)).toEqual([800, 1200]);
    const descending = await request(server).get("/api/packages?q=public%20discovery&sort=price_desc").expect(200);
    expect(descending.body.packages.map(pkg => pkg.pricePerPerson)).toEqual([1200, 800]);

    const page = await request(server).get("/api/packages?q=public%20discovery&page=2&limit=1").expect(200);
    expect(page.body.packages).toHaveLength(1);
    expect(page.body.pagination).toMatchObject({ page: 2, limit: 1, total: 2, totalPages: 2 });

    await request(server).get("/api/packages?minPrice=2000&maxPrice=1000").expect(400);
    await request(server).get("/api/packages?sort=unknown").expect(400);
    await request(server).get("/api/packages?limit=100").expect(400);
  });

  it("returns public package details and featured packages without exposing internal ownership fields", async () => {
    const created = await request(server).post("/api/manager/packages").set(manager.headers)
      .send(packagePayload({ name: "Public Detail Package" })).expect(201);

    const detail = await request(server).get(`/api/packages/${created.body.package.id}`).expect(200);
    expect(detail.body.package).toMatchObject({
      id: created.body.package.id,
      name: "Public Detail Package",
      category: { id: categoryId, name: "Package Test Catering" },
      manager: { businessName: "Package Test Catering One" },
    });
    expect(detail.body.package.menuItems[0].name).toBe("Chicken Roast");
    expect(detail.body.package).not.toHaveProperty("managerId");
    expect(detail.body.package.manager).not.toHaveProperty("userId");
    expect(detail.body.package.manager).not.toHaveProperty("status");

    const featured = await request(server).get("/api/packages/featured?limit=3").expect(200);
    expect(featured.body.packages.length).toBeLessThanOrEqual(3);
    expect(featured.body.packages.some(pkg => pkg.id === created.body.package.id)).toBe(true);

    await request(server).get("/api/packages/not-an-object-id").expect(400);
    await request(server).get(`/api/packages/${new ObjectId()}`).expect(404);
  });

  it("hides inactive, archived, inactive-category and suspended-manager packages from public discovery", async () => {
    const activePackage = await request(server).post("/api/manager/packages").set(manager.headers)
      .send(packagePayload({ name: "Visibility Control Package" })).expect(201);
    const activeId = new ObjectId(activePackage.body.package.id);

    const inactivePackage = await request(server).post("/api/manager/packages").set(manager.headers)
      .send(packagePayload({ name: "Inactive Visibility Package" })).expect(201);
    await request(server).patch(`/api/manager/packages/${inactivePackage.body.package.id}/availability`)
      .set(manager.headers).send({ status: "INACTIVE" }).expect(200);

    const archivedPackage = await request(server).post("/api/manager/packages").set(manager.headers)
      .send(packagePayload({ name: "Archived Visibility Package" })).expect(201);
    await getDatabase().collection("packages").updateOne(
      { _id: new ObjectId(archivedPackage.body.package.id) },
      { $set: { status: "ARCHIVED" } },
    );

    const inactiveCategory = await request(server).post("/api/admin/categories").set(admin.headers).send({
      name: "Publicly Hidden Category",
      description: "A category used to verify public package visibility filtering.",
    }).expect(201);
    const packageDocument = await getDatabase().collection("packages").findOne({ _id: activeId });
    const { _id, ...copy } = packageDocument;
    await getDatabase().collection("packages").insertOne({
      ...copy,
      _id: new ObjectId(),
      categoryId: new ObjectId(inactiveCategory.body.category.id),
      name: "Inactive Category Visibility Package",
    });
    await request(server).delete(`/api/admin/categories/${inactiveCategory.body.category.id}`)
      .set(admin.headers).expect(200);

    const managerUser = await getDatabase().collection("user").findOne({ email: manager.email });
    const managerRecord = await getDatabase().collection("managers").findOne({ userId: managerUser._id });
    await getDatabase().collection("managers").updateOne({ _id: managerRecord._id }, { $set: { status: "SUSPENDED" } });

    const listing = await request(server).get("/api/packages").expect(200);
    const names = listing.body.packages.map(pkg => pkg.name);
    expect(names).not.toContain("Visibility Control Package");
    expect(names).not.toContain("Inactive Visibility Package");
    expect(names).not.toContain("Archived Visibility Package");
    expect(names).not.toContain("Inactive Category Visibility Package");
    await request(server).get(`/api/packages/${activePackage.body.package.id}`).expect(404);

    await getDatabase().collection("managers").updateOne({ _id: managerRecord._id }, { $set: { status: "APPROVED" } });
  });

  it("protects package image upload and rejects missing, malformed and unsupported files", async () => {
    await request(server).post("/api/manager/packages/images").expect(401);
    await request(server).post("/api/manager/packages/images").set(manager.headers).expect(400);
    await request(server).post("/api/manager/packages/images").set(manager.headers)
      .attach("image", Buffer.from("not-an-image"), { filename: "fake.jpg", contentType: "image/jpeg" }).expect(400);
    await request(server).post("/api/manager/packages/images").set(manager.headers)
      .attach("image", Buffer.from("not-an-image"), { filename: "fake.gif", contentType: "image/gif" }).expect(400);
  });
});
