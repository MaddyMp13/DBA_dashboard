import { ensureSchema, pool } from "../server/db.js";

try {
  await ensureSchema();
  console.log("Database schema is ready.");
} finally {
  await pool.end();
}
