# Jal Sewa PostgreSQL database setup

The application uses PostgreSQL and the `jalmitra` database. `backend/database.sql` is the complete schema for a fresh installation. It creates accounts, user dashboard data, staff work assignments and field reports, issue reports, sanitation requests, and sample Greenfield Ward 06 dashboard data.

## Fresh installation

1. Create the database: `createdb jalmitra` (or use `CREATE DATABASE jalmitra` in PostgreSQL).
2. Run `psql -d jalmitra -f backend/database.sql`.
3. Copy `.env.example` to `.env` and set `DB_USER`, `DB_PASSWORD`, `DB_NAME`, and `SESSION_SECRET` for your machine.
4. Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM` with your email provider. Set `RESET_OTP_SECRET` to a separate random secret of at least 32 characters. Keep `.env` private.
5. Start the application with `npm start`.
6. Sign in as a user and open `/user/index.html`. The user dashboard reads the selected service area, water schedule, quality report, and community service records from PostgreSQL. Issue reports and sanitation requests are saved against the signed-in user.
7. Assign a complaint or sanitation request to a staff account using the example SQL below. Staff can then update its status and submit field reports from `/staff/index.html`.
8. Sign in as an administrator and open `/Admin/index.html`. The admin overview reads account, complaint, sanitation, water quality, supply coverage, and service area data from the same database.

## Existing installation

For an existing PostgreSQL installation, rerun `psql -d jalmitra -f backend/database.sql`. It uses `CREATE TABLE IF NOT EXISTS` and conflict-safe seed inserts, so existing accounts and records are preserved.

## User dashboard tables

- `user_dashboard_profiles` assigns each user to a service area. Accounts without an assignment are attached to the default service area the first time their dashboard loads.
- `service_areas` stores ward and zone details.
- `water_supply_schedules` stores recurring weekly supply windows. Weekday values use `0` for Sunday through `6` for Saturday.
- `water_quality_reports` stores test readings, result, and report notes.
- `community_services` stores sanitation, waste, and drainage service availability and visit dates.
- `issue_reports` stores user issue submissions, optional photos, status, and reference number.
- `sanitation_requests` stores user sanitation requests, status, and reference number.
- `staff_work_assignments` links a staff account to one issue report or sanitation request, with assignment and due dates.
- `staff_field_reports` stores staff visit outcomes and remarks.
- `staff_field_report_photos` stores up to six optional image attachments per field report.

The admin dashboard uses these shared tables; it does not need a separate admin-only table. Administrators can review sanitation requests and update their statuses. Account counts come from `users`, complaints from `issue_reports`, requests from `sanitation_requests`, water quality from `water_quality_reports`, and supply coverage and zone names from `water_supply_schedules` and `service_areas`.

## Assign work to a staff account

Use a real staff account ID and an existing report reference. Assignment is explicit; new user submissions are not automatically assigned.

```sql
-- Find staff account IDs and work references first.
SELECT id, full_name FROM users WHERE role = 'staff' AND is_active = TRUE;
SELECT id, reference_code FROM issue_reports WHERE status IN ('received', 'assigned', 'in_progress');
SELECT id, reference_code FROM sanitation_requests WHERE status IN ('received', 'assigned', 'in_progress');

-- Assign one issue report (replace the ID values).
INSERT INTO staff_work_assignments (staff_id, issue_report_id, due_at)
VALUES (1, 123, CURRENT_TIMESTAMP + INTERVAL '1 day');

-- Or assign one sanitation request instead.
INSERT INTO staff_work_assignments (staff_id, sanitation_request_id, due_at)
VALUES (1, 456, CURRENT_TIMESTAMP + INTERVAL '1 day');
```

Replace the sample `1`, `123`, or `456` values with the IDs returned by the lookup queries above.

The example Greenfield Ward 06 rows are starter data based on the current dashboard content. Replace them with your service area's real schedule, quality measurements, and service records before using the dashboard operationally.

To assign an existing user to a different area, set `user_dashboard_profiles.service_area_id` to the matching `service_areas.id` for that user's `user_id`.
