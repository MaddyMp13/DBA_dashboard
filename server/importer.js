import fs from "node:fs/promises";
import readXlsxFile from "read-excel-file/node";
import { leadColumns } from "./columns.js";
import { pool } from "./db.js";

const aliases = new Map([
  ["Date", "date"],
  ["Business Email ID", "business_email"],
  ["Email", "business_email"],
  ["Phone", "phone_number"],
  ["prospect_linkedIn_link", "prospect_linkedin_link"],
  ["sic_naics_code_link", "sic_naics_code_link"],
]);

const columnMaxLengths = {
  campaign_name: 255,
  agent_name: 255,
  calling_agent_name: 255,
  dispo: 255,
  email_status: 255,
  tenure: 255,
  first_name: 255,
  last_name: 255,
  business_email: 320,
  job_title: 255,
  job_level: 255,
  job_function: 255,
  company_name: 255,
  sub_industry: 255,
  industry: 255,
  company_size: 255,
  see_all_company_size: 255,
  city: 255,
  state: 255,
  zip_code: 50,
  country: 255,
  phone_number: 80,
  revenue: 255,
  sic_code: 80,
  naics_code: 80,
  qa_name: 255,
  qa_status: 255,
  primary_reason: 255,
  bounce_email_status: 255,
  source_file_name: 255,
};

function normalizeHeader(header) {
  const text = String(header || "").trim();
  if (aliases.has(text)) return aliases.get(text);
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function excelDateToIso(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);

  if (typeof value === "number") {
    const excelEpoch = Date.UTC(1899, 11, 30);
    return new Date(excelEpoch + value * 86400000).toISOString().slice(0, 10);
  }

  const text = String(value).trim();
  if (!text) return null;

  const dmy = text.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (dmy) {
    const [, day, month, rawYear] = dmy;
    const year = rawYear.length === 2 ? `20${rawYear}` : rawYear;
    return `${year.padStart(4, "0")}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }

  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

function cleanCell(column, value) {
  if (value === undefined || value === null || value === "") return null;
  if (column === "date" || column === "audited_date") return excelDateToIso(value);
  const text = String(value).trim();
  const maxLength = columnMaxLengths[column];
  return maxLength ? text.slice(0, maxLength) : text;
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (char === '"' && quoted && next === '"') {
      cell += '"';
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(cell);
      cell = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((item) => item.some((value) => String(value || "").trim()));
}

function getSheetRows(parsedWorkbook) {
  if (!Array.isArray(parsedWorkbook)) return [];
  if (Array.isArray(parsedWorkbook[0])) return parsedWorkbook;
  if (Array.isArray(parsedWorkbook[0]?.data)) return parsedWorkbook[0].data;
  return [];
}

export async function importExcel(file) {
  let sheetRows;
  if (file.originalname.toLowerCase().endsWith(".csv")) {
    sheetRows = parseCsv(await fs.readFile(file.path, "utf8"));
  } else {
    sheetRows = getSheetRows(await readXlsxFile(file.path));
  }

  const headers = (sheetRows[0] || []).map(normalizeHeader);
  const rows = sheetRows.slice(1).map((row) => {
    const item = {};
    headers.forEach((header, index) => {
      if (!header) return;
      item[header] = row[index];
    });
    return item;
  });

  if (rows.length === 0) {
    return { totalRows: 0, insertedRows: 0, duplicateRows: 0, failedRows: 0, errors: ["The sheet is empty."] };
  }

  const firstRowHeaders = Object.keys(rows[0]).map(normalizeHeader);
  const missingRequired = ["business_email", "phone_number"].filter((column) => !firstRowHeaders.includes(column));
  if (missingRequired.length === 2) {
    return {
      totalRows: rows.length,
      insertedRows: 0,
      duplicateRows: 0,
      failedRows: rows.length,
      errors: ["Include at least one identifier column: business_email or phone_number."],
    };
  }

  const values = [];
  const failed = [];

  rows.forEach((rawRow, index) => {
    const normalized = {};
    for (const [header, value] of Object.entries(rawRow)) {
      normalized[normalizeHeader(header)] = value;
    }
    normalized.source_file_name = file.originalname;

    if (!normalized.business_email && !normalized.phone_number) {
      failed.push({ row: index + 2, reason: "Missing both business_email and phone_number." });
      return;
    }

    const row = leadColumns.map((column) => cleanCell(column, normalized[column]));
    const hasAnyValue = row.some(Boolean);
    if (!hasAnyValue) return;

    values.push(row);
  });

  if (values.length === 0) {
    return { totalRows: rows.length, insertedRows: 0, duplicateRows: 0, failedRows: rows.length, errors: ["No usable rows found."] };
  }

  const placeholders = values.map(() => `(${leadColumns.map(() => "?").join(",")})`).join(",");
  const sql = `INSERT IGNORE INTO leads (${leadColumns.join(",")}) VALUES ${placeholders}`;
  const [result] = await pool.query(sql, values.flat());

  return {
    totalRows: rows.length,
    insertedRows: result.affectedRows,
    duplicateRows: Math.max(values.length - result.affectedRows - failed.length, 0),
    failedRows: failed.length,
    errors: failed.slice(0, 20).map((item) => `Row ${item.row}: ${item.reason}`),
  };
}
