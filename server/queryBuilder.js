import { filterColumns, leadColumns } from "./columns.js";

const allowedSortColumns = new Set(["id", ...leadColumns, "created_at", "updated_at"]);
const exactColumns = new Set([
  "campaign_name",
  "agent_name",
  "calling_agent_name",
  "dispo",
  "email_status",
  "job_level",
  "job_function",
  "industry",
  "sub_industry",
  "city",
  "state",
  "country",
  "qa_name",
  "qa_status",
  "bounce_email_status",
  "source_file_name",
]);

export function buildWhere(filters = {}) {
  const clauses = [];
  const values = [];

  if (filters.search) {
    clauses.push(`(
      first_name LIKE ? OR last_name LIKE ? OR business_email LIKE ? OR
      company_name LIKE ? OR phone_number LIKE ? OR job_title LIKE ?
    )`);
    const search = `%${filters.search}%`;
    values.push(search, search, search, search, search, search);
  }

  if (filters.dateFrom) {
    clauses.push("date >= ?");
    values.push(filters.dateFrom);
  }

  if (filters.dateTo) {
    clauses.push("date <= ?");
    values.push(filters.dateTo);
  }

  if (filters.auditedDateFrom) {
    clauses.push("audited_date >= ?");
    values.push(filters.auditedDateFrom);
  }

  if (filters.auditedDateTo) {
    clauses.push("audited_date <= ?");
    values.push(filters.auditedDateTo);
  }

  for (const column of filterColumns) {
    const selected = filters[column];
    if (!selected || !Array.isArray(selected) || selected.length === 0) continue;

    const cleanValues = selected.map(String).map((value) => value.trim()).filter(Boolean);
    if (cleanValues.length === 0) continue;

    if (exactColumns.has(column)) {
      clauses.push(`${column} IN (${cleanValues.map(() => "?").join(",")})`);
      values.push(...cleanValues);
    } else {
      clauses.push(`(${cleanValues.map(() => `${column} LIKE ?`).join(" OR ")})`);
      values.push(...cleanValues.map((value) => `%${value}%`));
    }
  }

  return {
    sql: clauses.length ? `WHERE ${clauses.join(" AND ")}` : "",
    values,
  };
}

export function buildSort(sortBy = "date", sortDir = "desc") {
  const column = allowedSortColumns.has(sortBy) ? sortBy : "date";
  const dir = String(sortDir).toLowerCase() === "asc" ? "ASC" : "DESC";
  return `ORDER BY ${column} ${dir}, id DESC`;
}
