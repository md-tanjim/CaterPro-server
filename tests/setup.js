import "dotenv/config";

// The integration suite must never connect to the development database.
process.env.NODE_ENV = "test";
process.env.DB_NAME = "caterpro_test";
process.env.PORT = "5011";
process.env.BETTER_AUTH_URL = "http://localhost:5011";
process.env.FRONTEND_URL = "http://localhost:3000";
