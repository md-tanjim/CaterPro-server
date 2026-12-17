import { MongoClient, type Db } from "mongodb";
import { env } from "./env.js";

let client: MongoClient | null = null;
let database: Db | null = null;

export async function connectToDatabase(): Promise<Db> {
  if (database) {
    return database;
  }

  client = new MongoClient(env.MONGODB_URI, {
    maxPoolSize: 20,
    minPoolSize: 0,
    serverSelectionTimeoutMS: 10_000,
  });

  await client.connect();

  database = client.db(env.DB_NAME);
  await database.command({ ping: 1 });

  console.log(`MongoDB connected: ${env.DB_NAME}`);

  return database;
}

export function getDatabase(): Db {
  if (!database) {
    throw new Error("Database is not connected. Call connectToDatabase() first.");
  }

  return database;
}

export function getMongoClient(): MongoClient {
  if (!client) {
    throw new Error("MongoDB client is not connected. Call connectToDatabase() first.");
  }

  return client;
}

export async function closeDatabase(): Promise<void> {
  if (client) {
    await client.close();
    client = null;
    database = null;
    console.log("MongoDB connection closed");
  }
}
