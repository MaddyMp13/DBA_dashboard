# Lead Dashboard

Internal MySQL dashboard for filtering, sorting, exporting, and importing lead data.

## Setup

1. Copy `.env.example` to `.env` and update the MySQL password/details.

2. Create the database tables:

```powershell
mysql -u root -p < database/schema.sql
```

3. Create an admin password hash:

```powershell
node scripts/hash-password.js YourStrongPassword
```

4. Insert the admin user in MySQL:

```sql
USE lead_dashboard;
INSERT INTO users (username, password_hash, role)
VALUES ('admin', 'PASTE_HASH_HERE', 'admin');
```

5. Start the app:

```powershell
npm.cmd run dev
```

Open `http://127.0.0.1:5173`.

## Import Format

Upload `.xlsx` or `.csv` files with headers matching the lead columns. The importer accepts `prospect_linkedIn_link` and stores it as `prospect_linkedin_link`.

Rows must include at least one of:

- `business_email`
- `phone_number`

Duplicate emails or phone numbers are skipped by the database unique indexes.

## Performance Notes

Filtering and pagination run in MySQL, so the browser does not load all records. For 20-25 lakh rows, keep indexes on commonly used filter columns. CSV export is used because Excel has practical row and memory limits for very large downloads.
