import { ObjectId, type Document } from "mongodb";
import { getDatabase } from "../../config/db.js";
import type { PublicPackageQuery } from "./public-package.validation.js";

type PublicPackageDocument = {
  _id: ObjectId;
  managerId: ObjectId;
  categoryId: ObjectId;
  name: string;
  description: string;
  imageUrl: string;
  pricePerPerson: number;
  minimumGuests: number;
  additionalInformation: string | null;
  menuItems: Array<{
    _id: ObjectId;
    name: string;
    description: string;
    foodCategory: "MAIN_COURSE" | "APPETIZER" | "DESSERT" | "BEVERAGE" | "OTHER";
    imageUrl: string | null;
  }>;
  status: "ACTIVE" | "INACTIVE" | "ARCHIVED";
  createdAt: Date;
  updatedAt: Date;
};

type PublicPackageResult = {
  id: string;
  name: string;
  description: string;
  imageUrl: string;
  pricePerPerson: number;
  minimumGuests: number;
  additionalInformation: string | null;
  menuItems: Array<{
    id: string;
    name: string;
    description: string;
    foodCategory: string;
    imageUrl: string | null;
  }>;
  createdAt: Date;
  updatedAt: Date;
  category: { id: string; name: string; slug: string; description: string; imageUrl: string | null };
  manager: {
    businessName: string | null;
    description: string | null;
    contactEmail: string | null;
    contactPhone: string | null;
    address: { city: string | null; area: string | null; streetAddress: string | null };
    logo: string | null;
    coverImage: string | null;
  };
};

function publicBasePipeline(): Document[] {
  return [
    { $match: { status: "ACTIVE" } },
    {
      $lookup: {
        from: "categories",
        localField: "categoryId",
        foreignField: "_id",
        as: "category",
      },
    },
    { $unwind: "$category" },
    { $match: { "category.isActive": true } },
    {
      $lookup: {
        from: "managers",
        localField: "managerId",
        foreignField: "_id",
        as: "manager",
      },
    },
    { $unwind: "$manager" },
    { $match: { "manager.status": "APPROVED" } },
  ];
}

function publicProjection(): Document {
  return {
    $project: {
      _id: 1,
      name: 1,
      description: 1,
      imageUrl: 1,
      pricePerPerson: 1,
      minimumGuests: 1,
      additionalInformation: 1,
      menuItems: 1,
      createdAt: 1,
      updatedAt: 1,
      category: {
        id: { $toString: "$category._id" },
        name: "$category.name",
        slug: "$category.slug",
        description: "$category.description",
        imageUrl: "$category.imageUrl",
      },
      manager: {
        businessName: "$manager.businessName",
        description: "$manager.description",
        contactEmail: "$manager.contactEmail",
        contactPhone: "$manager.contactPhone",
        address: "$manager.address",
        logo: "$manager.logo",
        coverImage: "$manager.coverImage",
      },
    },
  };
}

function serializePublicPackage(value: Record<string, unknown>): PublicPackageResult {
  const category = value.category as Record<string, unknown>;
  const manager = value.manager as Record<string, unknown>;
  const address = (manager.address ?? {}) as Record<string, unknown>;
  const items = Array.isArray(value.menuItems) ? value.menuItems : [];

  return {
    id: (value._id as ObjectId).toString(),
    name: value.name as string,
    description: value.description as string,
    imageUrl: value.imageUrl as string,
    pricePerPerson: value.pricePerPerson as number,
    minimumGuests: value.minimumGuests as number,
    additionalInformation: (value.additionalInformation as string | null) ?? null,
    menuItems: items.map((raw) => {
      const item = raw as Record<string, unknown>;
      return {
        id: (item._id as ObjectId).toString(),
        name: item.name as string,
        description: item.description as string,
        foodCategory: item.foodCategory as string,
        imageUrl: (item.imageUrl as string | null) ?? null,
      };
    }),
    createdAt: value.createdAt as Date,
    updatedAt: value.updatedAt as Date,
    category: {
      id: category.id as string,
      name: category.name as string,
      slug: category.slug as string,
      description: category.description as string,
      imageUrl: (category.imageUrl as string | null) ?? null,
    },
    manager: {
      businessName: (manager.businessName as string | null) ?? null,
      description: (manager.description as string | null) ?? null,
      contactEmail: (manager.contactEmail as string | null) ?? null,
      contactPhone: (manager.contactPhone as string | null) ?? null,
      address: {
        city: (address.city as string | null) ?? null,
        area: (address.area as string | null) ?? null,
        streetAddress: (address.streetAddress as string | null) ?? null,
      },
      logo: (manager.logo as string | null) ?? null,
      coverImage: (manager.coverImage as string | null) ?? null,
    },
  };
}

export async function listPublicPackages(query: PublicPackageQuery) {
  const match: Document = {};
  if (query.q) match.name = { $regex: query.q.replace(/[.*+?^${}()|[\\]\\]/g, "\\$&"), $options: "i" };
  if (query.categoryId) match.categoryId = new ObjectId(query.categoryId);
  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    match.pricePerPerson = {
      ...(query.minPrice !== undefined ? { $gte: query.minPrice } : {}),
      ...(query.maxPrice !== undefined ? { $lte: query.maxPrice } : {}),
    };
  }

  const sort: Document = query.sort === "price_asc"
    ? { pricePerPerson: 1, _id: 1 }
    : query.sort === "price_desc"
      ? { pricePerPerson: -1, _id: -1 }
      : { createdAt: -1, _id: -1 };

  const pipeline: Document[] = [
    ...publicBasePipeline(),
    ...(Object.keys(match).length ? [{ $match: match }] : []),
    {
      $facet: {
        packages: [
          { $sort: sort },
          { $skip: (query.page - 1) * query.limit },
          { $limit: query.limit },
          publicProjection(),
        ],
        metadata: [{ $count: "total" }],
      },
    },
  ];

  const [result] = await getDatabase().collection<PublicPackageDocument>("packages")
    .aggregate<{ packages: Record<string, unknown>[]; metadata: Array<{ total: number }> }>(pipeline)
    .toArray();

  const total = result?.metadata[0]?.total ?? 0;
  return {
    packages: (result?.packages ?? []).map(serializePublicPackage),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function getPublicPackageById(id: ObjectId) {
  const pipeline: Document[] = [
    ...publicBasePipeline(),
    { $match: { _id: id } },
    publicProjection(),
    { $limit: 1 },
  ];
  const [result] = await getDatabase().collection<PublicPackageDocument>("packages")
    .aggregate<Record<string, unknown>>(pipeline)
    .toArray();
  return result ? serializePublicPackage(result) : null;
}

export async function listFeaturedPackages(limit: number) {
  const pipeline: Document[] = [
    ...publicBasePipeline(),
    { $sort: { createdAt: -1, _id: -1 } },
    { $limit: limit },
    publicProjection(),
  ];
  const results = await getDatabase().collection<PublicPackageDocument>("packages")
    .aggregate<Record<string, unknown>>(pipeline)
    .toArray();
  return results.map(serializePublicPackage);
}
