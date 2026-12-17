import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { ObjectId } from "mongodb";
import { createApp } from "../src/app.js";
import { createAuth } from "../src/config/auth.js";
import { closeDatabase, connectToDatabase, getDatabase } from "../src/config/db.js";
import { ensureCategoryIndexes } from "../src/modules/categories/category.service.js";

const testPassword = "CaterPro_Category_Test!2026";
const testPort = Number(process.env.PORT);
let server;
let customer;
let admin;

async function createAccount(name, email) {
  const agent = request.agent(server);
  const signup = await agent.post("/api/auth/sign-up/email").send({
    name,
    email,
    password: testPassword,
  });
  expect(signup.status).toBe(200);
  const tokenResponse = await agent.get("/api/auth/token").expect(200);
  return {
    headers: { Authorization: `Bearer ${tokenResponse.body.token}` },
  };
}

describe("Category API", () => {
  beforeAll(async () => {
    await connectToDatabase();
    await getDatabase().dropDatabase();
    await ensureCategoryIndexes();

    server = createApp(createAuth()).listen(testPort);
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });

    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    customer = await createAccount("Category Test Customer", `category-customer-${suffix}@example.com`);
    admin = await createAccount("Category Test Admin", `category-admin-${suffix}@example.com`);

    await getDatabase().collection("user").updateOne(
      { email: `category-admin-${suffix}@example.com` },
      { $set: { role: "ADMIN" } },
    );
  }, 30_000);

  afterAll(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    try {
      await getDatabase().dropDatabase();
    } finally {
      await closeDatabase();
    }
  }, 30_000);

  it("allows public users to discover active categories only", async () => {
    await request(server).get("/api/categories").expect(200).expect(({ body }) => {
      expect(body).toMatchObject({ success: true, categories: [] });
    });
    await request(server).get("/api/admin/categories").expect(401);
    await request(server).get("/api/admin/categories").set(customer.headers).expect(403);
  });

  it("allows Admin to create, list, update and deactivate categories", async () => {
    const created = await request(server)
      .post("/api/admin/categories")
      .set(admin.headers)
      .send({
        name: "Wedding Catering",
        description: "Catering services for weddings and related celebrations.",
        imageUrl: "https://example.com/wedding-catering.jpg",
      })
      .expect(201);

    const category = created.body.category;
    expect(category).toMatchObject({
      name: "Wedding Catering",
      slug: "wedding-catering",
      isActive: true,
      imageUrl: "https://example.com/wedding-catering.jpg",
    });
    expect(ObjectId.isValid(category.id)).toBe(true);

    const publicList = await request(server).get("/api/categories").expect(200);
    expect(publicList.body.categories).toHaveLength(1);
    expect(publicList.body.categories[0].id).toBe(category.id);

    const adminList = await request(server)
      .get("/api/admin/categories")
      .set(admin.headers)
      .expect(200);
    expect(adminList.body.categories).toHaveLength(1);

    const updated = await request(server)
      .patch(`/api/admin/categories/${category.id}`)
      .set(admin.headers)
      .send({ name: "Wedding & Reception", isActive: true })
      .expect(200);
    expect(updated.body.category.slug).toBe("wedding-reception");
    expect(updated.body.category.description).toBe("Catering services for weddings and related celebrations.");

    await request(server)
      .delete(`/api/admin/categories/${category.id}`)
      .set(admin.headers)
      .expect(200)
      .expect(({ body }) => expect(body.category.isActive).toBe(false));

    const publicAfterDeactivate = await request(server).get("/api/categories").expect(200);
    expect(publicAfterDeactivate.body.categories).toHaveLength(0);

    const adminAfterDeactivate = await request(server)
      .get("/api/admin/categories")
      .set(admin.headers)
      .expect(200);
    expect(adminAfterDeactivate.body.categories).toHaveLength(1);
    expect(adminAfterDeactivate.body.categories[0].isActive).toBe(false);
  });

  it("validates input and prevents duplicate category names", async () => {
    await request(server)
      .post("/api/admin/categories")
      .set(admin.headers)
      .send({ name: "x", description: "short" })
      .expect(400);

    await request(server)
      .post("/api/admin/categories")
      .set(admin.headers)
      .send({
        name: "Corporate Events",
        description: "Professional catering for corporate meetings and events.",
      })
      .expect(201);

    await request(server)
      .post("/api/admin/categories")
      .set(admin.headers)
      .send({
        name: "  corporate events ",
        description: "Another description for the same category name.",
      })
      .expect(409);

    await request(server)
      .patch("/api/admin/categories/not-an-object-id")
      .set(admin.headers)
      .send({ isActive: false })
      .expect(400);

    await request(server)
      .patch(`/api/admin/categories/${new ObjectId()}`)
      .set(admin.headers)
      .send({ isActive: false })
      .expect(404);

    await request(server)
      .patch("/api/admin/categories/invalid")
      .set(customer.headers)
      .send({ isActive: false })
      .expect(403);
  });
});
