import fs from "node:fs";
import path from "node:path";
import express from "express";
import cors from "cors";
import multer from "multer";
import { config } from "./config.js";
import { login, requireAuth } from "./auth.js";
import { ensureSchema, pool } from "./db.js";
import { columnLabels, filterColumns, leadColumns } from "./columns.js";
import { buildSort, buildWhere } from "./queryBuilder.js";
import { importExcel } from "./importer.js";

const app = express();
const uploadDir = path.resolve("uploads");
fs.mkdirSync(uploadDir, { recursive: true });
const statsColumns = ["campaign_name", "job_level", "job_function", "qa_status", "primary_reason"];
const maxUploadFileSizeMb = 200;
const qaQualifiedCondition = `
  LOWER(TRIM(\`qa_status\`)) LIKE '%qualified%'
  AND LOWER(TRIM(\`qa_status\`)) NOT LIKE '%not qualified%'
  AND LOWER(TRIM(\`qa_status\`)) NOT LIKE '%not-qualified%'
  AND LOWER(TRIM(\`qa_status\`)) NOT LIKE '%not_qualified%'
  AND LOWER(TRIM(\`qa_status\`)) NOT LIKE '%unqualified%'
  AND LOWER(TRIM(\`qa_status\`)) NOT LIKE '%disqualified%'
`;

const upload = multer({
  dest: uploadDir,
  limits: { fileSize: maxUploadFileSizeMb * 1024 * 1024 },
});

const localDevOriginPattern = /^http:\/\/(127\.0\.0\.1|localhost):\d+$/;
const allowedOrigins = new Set([config.clientOrigin].filter(Boolean));

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin) || localDevOriginPattern.test(origin)) {
      callback(null, true);
      return;
    }

    callback(new Error(`Origin ${origin} is not allowed by CORS.`));
  },
  credentials: true,
}));
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", async (_req, res) => {
  const [rows] = await pool.query("SELECT 1 AS ok");
  res.json({ ok: rows[0].ok === 1 });
});

app.post("/api/auth/login", login);

app.get("/api/meta", requireAuth, (_req, res) => {
  res.json({ columns: leadColumns, labels: columnLabels, filterColumns });
});

app.post("/api/leads/search", requireAuth, async (req, res) => {
  const { filters = {}, page = 1, pageSize = 50, sortBy = "date", sortDir = "desc" } = req.body || {};
  const limit = Math.min(Math.max(Number(pageSize) || 50, 10), 200);
  const offset = (Math.max(Number(page) || 1, 1) - 1) * limit;
  const where = buildWhere(filters);
  const sort = buildSort(sortBy, sortDir);

  const [countRows] = await pool.query(`SELECT COUNT(*) AS total FROM leads ${where.sql}`, where.values);
  const [rows] = await pool.query(
    `SELECT id, ${leadColumns.join(",")} FROM leads ${where.sql} ${sort} LIMIT ? OFFSET ?`,
    [...where.values, limit, offset]
  );

  res.json({ rows, total: countRows[0].total, page: Number(page), pageSize: limit });
});

app.post("/api/leads/stats", requireAuth, async (req, res) => {
  const { filters = {} } = req.body || {};
  const where = buildWhere(filters);
  const [[countRow]] = await pool.query(`SELECT COUNT(*) AS total FROM leads ${where.sql}`, where.values);
  const qaQualifiedSql = where.sql
    ? `${where.sql} AND ${qaQualifiedCondition}`
    : `WHERE ${qaQualifiedCondition}`;
  const [[qaQualifiedRow]] = await pool.query(`SELECT COUNT(*) AS total FROM leads ${qaQualifiedSql}`, where.values);
  const monthlySql = where.sql
    ? `${where.sql} AND \`date\` IS NOT NULL`
    : "WHERE `date` IS NOT NULL";
  const [monthlyRows] = await pool.query(
    `SELECT
       DATE_FORMAT(\`date\`, '%Y-%m') AS month,
       DATE_FORMAT(MIN(\`date\`), '%b %Y') AS label,
       COUNT(*) AS total,
       SUM(CASE WHEN ${qaQualifiedCondition} THEN 1 ELSE 0 END) AS qaQualified
     FROM leads
     ${monthlySql}
     GROUP BY month
     ORDER BY month ASC`,
    where.values
  );
  const stats = {};

  for (const column of statsColumns) {
    const columnName = `\`${column}\``;
    const filterSql = where.sql
      ? `${where.sql} AND ${columnName} IS NOT NULL AND ${columnName} <> ''`
      : `WHERE ${columnName} IS NOT NULL AND ${columnName} <> ''`;

    const [rows] = await pool.query(
      `SELECT ${columnName} AS value, COUNT(*) AS count
       FROM leads
       ${filterSql}
       GROUP BY ${columnName}
       ORDER BY count DESC, ${columnName} ASC`,
      where.values
    );
    stats[column] = rows;
  }

  res.json({
    total: countRow.total,
    qaQualifiedTotal: qaQualifiedRow.total,
    monthlyTrend: monthlyRows,
    stats,
  });
});

app.get("/api/leads/options/:column", requireAuth, async (req, res) => {
  const column = req.params.column;
  if (!filterColumns.includes(column)) return res.status(400).json({ error: "Unsupported filter column." });

  const search = String(req.query.search || "").trim();
  const limit = Math.min(Math.max(Number(req.query.limit) || 75, 1), 1000);
  const values = [];
  let where = `${column} IS NOT NULL AND ${column} <> ''`;
  if (search) {
    where += ` AND ${column} LIKE ?`;
    values.push(`%${search}%`);
  }

  const [rows] = await pool.query(
    `SELECT ${column} AS value, COUNT(*) AS count
     FROM leads
     WHERE ${where}
     GROUP BY ${column}
     ORDER BY count DESC, ${column} ASC
     LIMIT ?`,
    [...values, limit]
  );

  res.json({ options: rows });
});

app.post("/api/leads/export", requireAuth, async (req, res) => {
  const { filters = {}, sortBy = "date", sortDir = "desc" } = req.body || {};
  const where = buildWhere(filters);
  const sort = buildSort(sortBy, sortDir);

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="filtered-leads-${Date.now()}.csv"`);
  res.write(`${["id", ...leadColumns].join(",")}\n`);

  const [rows] = await pool.query(`SELECT id, ${leadColumns.join(",")} FROM leads ${where.sql} ${sort}`, where.values);
  for (const row of rows) {
    const line = ["id", ...leadColumns]
      .map((column) => {
        const value = row[column] ?? "";
        return `"${String(value).replace(/"/g, '""')}"`;
      })
      .join(",");
    res.write(`${line}\n`);
  }

  res.end();
});

app.post("/api/leads/import", requireAuth, upload.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Excel file is required." });

  try {
    const result = await importExcel(req.file);
    res.json(result);
  } finally {
    fs.rm(req.file.path, { force: true }, () => { });
  }
});

app.use(express.static("dist"));

app.use((_req, res) => {
  res.sendFile(path.resolve("dist/index.html"));
});

app.use((err, _req, res, _next) => {
  console.error(err);

  if (err?.code === "ER_ACCESS_DENIED_ERROR") {
    return res.status(500).json({ error: "MySQL access denied. Check DB_USER and DB_PASSWORD in .env." });
  }

  if (err?.code === "ER_BAD_DB_ERROR") {
    return res.status(500).json({ error: "MySQL database not found. Run database/schema.sql or update DB_NAME." });
  }

  if (err?.code === "ECONNREFUSED") {
    return res.status(500).json({ error: "MySQL is not running or DB_HOST/DB_PORT is incorrect." });
  }

  if (err?.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ error: `File is too large. Upload files up to ${maxUploadFileSizeMb} MB.` });
  }

  if (err?.code?.startsWith?.("ER_")) {
    return res.status(500).json({ error: `MySQL error: ${err.sqlMessage || err.message}` });
  }

  return res.status(500).json({ error: "Server error. Check the API terminal logs." });
});

await ensureSchema();

app.listen(config.port, () => {
  console.log(`Lead dashboard API running on http://127.0.0.1:${config.port}`);
});
