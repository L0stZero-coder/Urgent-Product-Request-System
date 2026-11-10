# BY AIR DELIVERY REQUESTS

A separate warehouse web app for urgent stock requests. It opens directly to the request board at its own HTTPS address and uses existing Unitrix employee accounts and role assignments.

- Staff can submit requests. Manager and Administrator accounts can change status, review duplicates, and read activity. The existing role assignments determine which Dispatch and Logistics employees have management access.
- Administrators can open **Staff Accounts → Add Staff** to create a login for a new warehouse assistant. Existing employee accounts can sign in with their current credentials.
- Administrators can adjust request permissions from **Role permissions**. These settings are stored in the existing Unitrix role-permissions table. Turn off **View all by-air columns** for Staff to show each employee only their own column. Sign in again after a permission change to refresh the displayed controls.
- Duplicate checks compare the normalized model or specification with the product name, including reordered words and single-character typos in longer names. Confirmation creates a separate request and flags matching cards. Submissions, status changes, and permission changes are recorded.

## Deploy on TGHO

1. Back up the existing Unitrix database and apply [migration 008](database/migrations/008_air_delivery_requests.sql) to that database. The SQL targets the standard `wye_task_platform` database. If production uses a different schema name, adjust the migration's `USE` statement to match. [schema.sql](database/schema.sql) can initialize an isolated development database.
2. On the central TGHO host, copy [the production example](.env.production.example) to `.env`. Set `CLIENT_URL=https://airdelivery`. Configure the existing Unitrix database connection and a dedicated JWT secret for this deployment. The example runs the application on loopback port 4010 behind an HTTPS reverse proxy. Build with `npm ci` and `npm run build`, then start with `npm start`.
3. Configure internal DNS and the TLS reverse proxy to serve `https://airdelivery` with a certificate trusted by warehouse devices, with the frontend and `/api` on that same origin. Send traffic for this hostname to the request app's port and stream `/api/events` without buffering. Run one request app process so every connected client receives live updates.
4. Use the existing TGHO central-host setup as the reference. Ensure each authorized wired and wireless subnet resolves and reaches the same HTTPS hostname. Scope routing and firewall access to the authorized warehouse subnets and keep the database on its existing private network.
5. Open the same URL from Ethernet and from each warehouse Wi-Fi network. Use two employee accounts to submit a request and change its status. Check both devices update without reloading, then switch one device to a different network and verify it still shows the same records.

The GitHub repository holds the release and configuration examples. The live HTTPS hostname and access from each warehouse network are confirmed during deployment.
