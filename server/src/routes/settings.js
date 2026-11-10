import { Router } from 'express';
import { z } from 'zod';
import { allowRoles } from '../middleware/auth.js';
import { pool } from '../config/database.js';
import { logActivity } from '../utils/activity.js';
import { canEditRolePermission, getAllRolePermissions, permissionCatalog } from '../utils/permissions.js';

const router = Router();
const catalog = permissionCatalog.filter(({ key }) => key.startsWith('air.'));
const keys = new Set(catalog.map(({ key }) => key));
const updateSchema = z.strictObject({
  rolePermissions: z.strictObject({
    manager: z.record(z.string(), z.boolean()).optional(),
    staff: z.record(z.string(), z.boolean()).optional(),
  }),
});

router.use(allowRoles('admin'));

async function settingsPayload() {
  const roles = await getAllRolePermissions();
  const rolePermissions = Object.fromEntries(Object.entries(roles).map(([role, permissions]) => [
    role, Object.fromEntries(Object.entries(permissions).filter(([key]) => keys.has(key))),
  ]));
  return { permissionCatalog: catalog, rolePermissions };
}

router.get('/', async (req, res) => res.json(await settingsPayload()));

router.patch('/', async (req, res) => {
  const { rolePermissions } = updateSchema.parse(req.body);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    for (const [role, permissions] of Object.entries(rolePermissions)) {
      for (const [key, enabled] of Object.entries(permissions)) {
        if (!keys.has(key) || !canEditRolePermission(role, key)) continue;
        await connection.execute(
          `INSERT INTO role_permissions (role, permission_key, enabled, updated_by)
           VALUES (?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE enabled = VALUES(enabled),
             updated_by = VALUES(updated_by), updated_at = CURRENT_TIMESTAMP`,
          [role, key, enabled, req.user.id],
        );
      }
    }
    await logActivity(req.user.id, 'air_request.permissions_updated', { roles: Object.keys(rolePermissions) }, connection);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
  return res.json(await settingsPayload());
});

export default router;
