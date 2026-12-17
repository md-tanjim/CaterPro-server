import { describe, it, expect } from "vitest";
import { createPackageSchema, updatePackageSchema } from "../src/modules/packages/package.validation.js";

const valid = {
  name: "Wedding Package",
  description: "A complete catering package for wedding celebrations.",
  categoryId: "507f1f77bcf86cd799439011",
  imageUrl: "https://i.ibb.co/example/package.jpg",
  pricePerPerson: 1250.5,
  minimumGuests: 50,
  menuItems: [{
    name: "Chicken Roast",
    description: "Traditional roasted chicken with aromatic rice.",
    foodCategory: "MAIN_COURSE",
  }],
};

describe("Package validation", () => {
  it("accepts a valid package with embedded menu items", () => {
    expect(createPackageSchema.safeParse(valid).success).toBe(true);
  });
  it("requires an ImgBB HTTPS image and positive price and guest minimum", () => {
    expect(createPackageSchema.safeParse({ ...valid, imageUrl: "" }).success).toBe(false);
    expect(createPackageSchema.safeParse({ ...valid, pricePerPerson: -1 }).success).toBe(false);
    expect(createPackageSchema.safeParse({ ...valid, pricePerPerson: 1.234 }).success).toBe(false);
    expect(createPackageSchema.safeParse({ ...valid, minimumGuests: 0 }).success).toBe(false);
  });
  it("rejects client-supplied ownership and system fields", () => {
    expect(createPackageSchema.safeParse({ ...valid, managerId: "507f1f77bcf86cd799439011" }).success).toBe(false);
    expect(createPackageSchema.safeParse({ ...valid, status: "ARCHIVED" }).success).toBe(false);
  });
  it("allows partial updates but rejects empty or unknown-field updates", () => {
    expect(updatePackageSchema.safeParse({ name: "New Package Name" }).success).toBe(true);
    expect(updatePackageSchema.safeParse({}).success).toBe(false);
    expect(updatePackageSchema.safeParse({ managerId: "507f1f77bcf86cd799439011" }).success).toBe(false);
  });
});
