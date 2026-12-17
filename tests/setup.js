import "dotenv/config";

// The integration suite must never connect to the development database.
process.env.NODE_ENV = "test";
const testPort = 5100 + (process.pid % 500);
process.env.DB_NAME = `caterpro_test_${process.pid}`;
process.env.PORT = String(testPort);
process.env.BETTER_AUTH_URL = `http://localhost:${testPort}`;
process.env.FRONTEND_URL = "http://localhost:3000";
