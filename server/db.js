import mysql from "mysql2/promise";
import { config } from "./config.js";

export const pool = mysql.createPool(config.db);

const leadColumnDefinitions = {
  date: "DATE NULL",
  campaign_name: "VARCHAR(255) NULL",
  agent_name: "VARCHAR(255) NULL",
  calling_agent_name: "VARCHAR(255) NULL",
  comment: "TEXT NULL",
  dispo: "VARCHAR(255) NULL",
  notes: "TEXT NULL",
  email_status: "VARCHAR(255) NULL",
  tenure: "VARCHAR(255) NULL",
  first_name: "VARCHAR(255) NULL",
  last_name: "VARCHAR(255) NULL",
  business_email: "VARCHAR(320) NULL",
  prospect_linkedin_link: "TEXT NULL",
  job_title: "VARCHAR(255) NULL",
  job_level: "VARCHAR(255) NULL",
  job_function: "VARCHAR(255) NULL",
  company_name: "VARCHAR(255) NULL",
  company_website: "TEXT NULL",
  sub_industry: "VARCHAR(255) NULL",
  industry: "VARCHAR(255) NULL",
  company_size: "VARCHAR(255) NULL",
  see_all_company_size: "VARCHAR(255) NULL",
  industry_link: "TEXT NULL",
  address: "TEXT NULL",
  city: "VARCHAR(255) NULL",
  state: "VARCHAR(255) NULL",
  zip_code: "VARCHAR(50) NULL",
  address_link: "TEXT NULL",
  country: "VARCHAR(255) NULL",
  phone_number: "VARCHAR(80) NULL",
  phone_number_link: "TEXT NULL",
  revenue: "VARCHAR(255) NULL",
  revenue_link: "TEXT NULL",
  sic_code: "VARCHAR(80) NULL",
  naics_code: "VARCHAR(80) NULL",
  sic_naics_code_link: "TEXT NULL",
  audited_date: "DATE NULL",
  qa_name: "VARCHAR(255) NULL",
  qa_status: "VARCHAR(255) NULL",
  primary_reason: "VARCHAR(255) NULL",
  description: "TEXT NULL",
  bounce_email_status: "VARCHAR(255) NULL",
  source_file_name: "VARCHAR(255) NULL",
};

export async function ensureSchema() {
  const [existingColumns] = await pool.query(
    `SELECT COLUMN_NAME
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'leads'`
  );
  const existingColumnNames = new Set(existingColumns.map((row) => row.COLUMN_NAME));

  for (const [column, definition] of Object.entries(leadColumnDefinitions)) {
    if (!existingColumnNames.has(column)) {
      await pool.query(`ALTER TABLE leads ADD COLUMN \`${column}\` ${definition}`);
    }
  }

  const [[sourceFileNameIndex]] = await pool.query(
    `SELECT COUNT(*) AS count
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'leads'
       AND INDEX_NAME = 'idx_source_file_name'`
  );

  if (Number(sourceFileNameIndex.count) === 0) {
    await pool.query("CREATE INDEX idx_source_file_name ON leads (source_file_name)");
  }
}
