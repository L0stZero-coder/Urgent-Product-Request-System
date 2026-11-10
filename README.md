# BY AIR DELIVERY REQUESTS

Urgent stock requests are part of the Unitrix warehouse workspace. Sign in with an existing Unitrix employee account and open **By Air Delivery Requests** in the sidebar. The route is `/air-delivery-requests` on the existing app origin.

- Staff accounts can submit requests. Manager and administrator accounts can change status and review duplicates and per-request activity. The existing platform models dispatch and senior management access through Manager and Administrator assignments.
- Administrators can configure board access, all-column visibility, Staff submission access, and management access under **Settings → Role permissions**. Turn off **View all by-air columns** for Staff to restrict board reads to their own columns. API authorization uses current account permissions on each request. Sign in again to refresh displayed controls after a grant changes.
- Duplicate checks include pending and completed requests. They compare both the normalized specification and the product name. The name check handles reordered words and a single typo in longer names. Confirmation creates a separate request and flags every matching card. The activity log captures submissions and status changes.

## Deploy on the existing warehouse host

1. Back up the existing Unitrix database. Apply [migration 008](database/migrations/008_air_delivery_requests.sql) to it using the existing migration process. The SQL targets the standard `wye_task_platform` database. If the deployed instance uses a different database name, update the migration's `USE` statement to that existing schema before applying. For a new development database, [schema.sql](database/schema.sql) includes these tables.
2. Build the integrated Unitrix client with `npm ci` and `npm run build`. Deploy the server and built client through the existing Unitrix release process using the same database connection, employee accounts and JWT signing secret. Use the same HTTPS origin for the web client and API. Keep a single Node application process for this deployment so its existing server-sent event stream reaches all connected clients. The reverse proxy must stream `/api/events` without response buffering.
3. Use the TGHO internal host and routing that serve warehouse clients, with one stable internal HTTPS hostname that resolves from each authorized wired and wireless subnet. Configure any required routes and firewall rules to allow only the authorized subnets to reach the app's HTTPS listener. Keep the database on the server or its existing private network. Delivery Count's documented same-Wi-Fi access provides the central-host reference, while cross-router reachability requires the actual TGHO routing, DNS and firewall configuration.
4. From one device on Ethernet and one device on **each** warehouse Wi-Fi network, open the same HTTPS URL ending in `/air-delivery-requests`. Sign in as two different employees, submit a test request from one device, and verify that it appears on the other without a reload. Complete it from a Manager account, check that both cards update, and reconnect a device through a different router to verify it sees the same saved data and status.

This repository contains the integrated application release. A GitHub push does not apply the database migration, deploy the host, or configure the warehouse network.

## Unitrix Task Platform reference

A warehouse task management application for admins, managers, and warehouse staff.

## Stack

- React + Vite frontend
- Node.js + Express API
- MySQL database
- JWT authentication with role-based access control

## Local setup

1. Install Node.js 20+ and MySQL 8.4+ (`winget install --id Oracle.MySQL --exact`).
2. Copy `.env.example` to `.env` and update the database credentials and secrets.
3. Install packages with `npm install`.
4. Start the local MySQL process with `npm run db:start` and keep that terminal open.
5. Create the database by running `database/schema.sql` in MySQL.
6. Create the first administrator with `npm run seed:admin -w server`.
7. Start MySQL, the API, and the website together with `npm run dev`.

The Unitrix frontend runs at `http://localhost:5174` and the API at `http://localhost:4000`.

## Test on phones over local Wi-Fi

`npm run dev` exposes the website and API to the computer's private network. Connect the phone to the same router, find the computer's IPv4 address with `ipconfig`, then open `http://<computer-ip>:5174` on the phone. The frontend automatically uses the matching LAN address for the API.

Allow TCP ports `5174` and `4000` through Windows Firewall for `LocalSubnet` only. Keep MySQL bound to localhost, do not configure router port forwarding, and use test accounts because local development traffic uses HTTP rather than encrypted HTTPS.

For an existing database, apply new files in `database/migrations` in numeric order. Migration `002_recurring_tasks_notifications.sql` adds recurring schedules, generated-task links, and in-app notifications. Migration `003_multi_assignee_tasks.sql` preserves existing assignments and enables task teams. Migration `005_task_team_leaders_feedback.sql` adds task Team Leaders and Staff performance feedback. Migration `006_staff_task_approval.sql` adds approval for Staff-created tasks before they enter reports and CSV exports. Migration `007_director_demo_readiness.sql` adds app settings, role permissions, central audit support, and task photo attachments.

## Useful commands

```bash
npm run dev
npm run db:start
npm run check
npm run build
npm run preview:built
npm run backup:db
npm start
```

`npm run preview:built` builds the React app and serves the built files through the Node API so you can test refreshes on routes like `/tasks/1`, `/team`, `/reports/daily`, and `/pending-approvals` before hosting.

`npm run backup:db` creates a MySQL dump in `.local/backups`. Restores are intentionally guarded and require an explicit backup file plus `-Force`, for example:

```powershell
npm run restore:db -- -BackupFile .local\backups\wye_task_platform-20260625-120000.sql -Force
```

## Roles

- **Admin:** user management, all task actions, recurring schedules, dashboard and reports.
- **Manager:** task creation, assignment, recurring schedules, progress monitoring and reports.
- **Staff:** view assigned tasks, move tasks through the workflow, add notes, and receive notifications.

Tasks and recurring schedules can be assigned to multiple staff members. Every assigned member can access and update the shared task, while reports count the task once and include it in each member's workload. Daily and weekly schedules generate normal tasks automatically. Notification alerts cover assignments, due-soon and overdue work, notes, recurring-task creation, and completion updates.

Director-demo readiness features include a richer executive dashboard, Admin settings for role permissions, a central audit log, and photo evidence attachments on task detail pages.

CSV is an export format only. MySQL is the system of record.

Local MySQL data remains under the existing `%LOCALAPPDATA%\WYE-Task-Platform` compatibility path and is not committed to Git.

For domain and hosting preparation, see `docs/deployment-readiness.md`.
