import { createHmac, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../config/database.js';
import { allowPermission } from '../middleware/auth.js';
import { logActivity } from '../utils/activity.js';
import { matchingProduct, specificationKey } from '../utils/airRequestMatching.js';
import { broadcastEvent } from '../utils/events.js';
import { hasPermission } from '../utils/permissions.js';

const router = Router();
const requestSchema = z.object({
  product: z.string().trim().min(1).max(160).regex(/[\p{L}\p{N}]/u),
  specification: z.string().trim().min(1).max(160).regex(/[\p{L}\p{N}]/u),
  quantity: z.number().int().min(1).max(2147483647),
  reason: z.string().trim().min(1).max(1000),
  notes: z.string().trim().max(2000).default(''),
  submissionKey: z.uuid(),
  confirmation: z.string().regex(/^[a-f0-9]{64}$/).optional(),
});
const statusSchema = z.object({
  status: z.enum(['pending', 'completed']),
  previousStatus: z.enum(['pending', 'completed']),
});

router.use(allowPermission('air.view'), (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

function isoTime(epoch) {
  return new Date(Math.round(Number(epoch) * 1000)).toISOString();
}

async function transaction(work) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function addHistory(connection, requestId, user, action, previous = null, next = null) {
  await connection.execute(
    `INSERT INTO air_request_history
       (request_id, actor_id, actor_name, action, previous_status, new_status)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [requestId, user.id, user.name, action, previous, next],
  );
}

router.get('/', async (req, res) => {
  const all = hasPermission(req.user, 'air.viewAll');
  const [[requests], [staff]] = await Promise.all([
    pool.execute(
      `SELECT r.id, r.product, r.specification, r.quantity, r.reason, r.notes, r.status,
        r.submitted_by AS staffId, u.name AS staffName, UNIX_TIMESTAMP(r.submitted_at) AS submittedAt,
        a.name AS statusChangedBy, UNIX_TIMESTAMP(r.status_changed_at) AS statusChangedAt,
        (EXISTS (SELECT 1 FROM air_request_duplicates d WHERE d.request_id = r.id)
         OR EXISTS (SELECT 1 FROM air_request_duplicates d WHERE d.earlier_request_id = r.id)) AS duplicate
       FROM air_requests r JOIN users u ON u.id = r.submitted_by
       JOIN users a ON a.id = r.status_changed_by
       ${all ? '' : 'WHERE r.submitted_by = ?'}
       ORDER BY r.id DESC`, all ? [] : [req.user.id],
    ),
    pool.execute(
      all ? "SELECT id, name FROM users WHERE role = 'staff' AND is_active = TRUE ORDER BY name, id"
        : 'SELECT id, name FROM users WHERE id = ? AND role = ?',
      all ? [] : [req.user.id, 'staff'],
    ),
  ]);
  const columns = new Map(staff.map((member) => [member.id, member]));
  for (const request of requests) {
    if (!columns.has(request.staffId)) columns.set(request.staffId, { id: request.staffId, name: request.staffName });
  }
  res.json({
    staff: [...columns.values()],
    requests: requests.map((request) => ({
      ...request,
      duplicate: Boolean(request.duplicate),
      submittedAt: isoTime(request.submittedAt),
      statusChangedAt: isoTime(request.statusChangedAt),
    })),
  });
});

router.post('/', allowPermission('air.create'), async (req, res) => {
  const { confirmation, ...input } = requestSchema.parse(req.body);
  const modelKey = specificationKey(input.specification);
  const result = await transaction(async (connection) => {
    // Serialize submissions across employees and app processes before reading candidates.
    const [lock] = await connection.execute('SELECT id FROM air_request_submission_lock WHERE id = 1 FOR UPDATE');
    if (!lock.length) throw new Error('The air-request submission lock is missing. Apply migration 008.');
    const [existing] = await connection.execute(
      'SELECT id FROM air_requests WHERE submitted_by = ? AND submission_key = ?',
      [req.user.id, input.submissionKey],
    );
    if (existing.length) return { id: existing[0].id, replay: true };

    const [candidates] = await connection.execute(
      `SELECT r.id, r.product, r.submitted_by AS staffId, u.name AS staffName
       FROM air_requests r JOIN users u ON u.id = r.submitted_by
       WHERE r.specification_key = ? ORDER BY r.id DESC`, [modelKey],
    );
    const matches = candidates.filter((candidate) => matchingProduct(input.product, candidate.product));
    if (matches.length) {
      const expected = createHmac('sha256', process.env.JWT_SECRET)
        .update(JSON.stringify(['air-request-confirmation', req.user.id, input, matches.map(({ id }) => id)]))
        .digest('hex');
      if (!confirmation || !timingSafeEqual(Buffer.from(confirmation, 'hex'), Buffer.from(expected, 'hex'))) {
        const visible = matches.find((match) => match.staffId === req.user.id || hasPermission(req.user, 'air.viewAll'));
        return {
          code: 'AIR_DUPLICATE',
          message: `This product has already been requested by ${visible?.staffName || 'another staff member'}. Would you still like to submit another request?`,
          confirmation: expected,
        };
      }
    }

    const [insert] = await connection.execute(
      `INSERT INTO air_requests (product, specification, specification_key, quantity, reason,
        notes, submitted_by, submission_key, status_changed_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [input.product, input.specification, modelKey, input.quantity, input.reason, input.notes,
        req.user.id, input.submissionKey, req.user.id],
    );
    const id = insert.insertId;
    await addHistory(connection, id, req.user, 'submitted', null, 'pending');
    for (const match of matches) {
      await connection.execute(
        'INSERT INTO air_request_duplicates (request_id, earlier_request_id) VALUES (?, ?)', [id, match.id],
      );
      await addHistory(connection, match.id, req.user, 'duplicate_linked');
    }
    if (matches.length) await addHistory(connection, id, req.user, 'duplicate_linked');
    await logActivity(req.user.id, 'air_request.submitted', { requestId: id, duplicate: matches.length > 0 }, connection);
    return { id };
  });
  if (result.code) return res.status(409).json(result);
  if (!result.replay) broadcastEvent('air_requests.changed');
  return res.status(result.replay ? 200 : 201).json({ id: result.id });
});

router.get('/:id/history', allowPermission('air.manage'), async (req, res) => {
  const id = z.coerce.number().int().positive().parse(req.params.id);
  const all = hasPermission(req.user, 'air.viewAll');
  const [history] = await pool.execute(
    `SELECT h.id, h.actor_name AS actorName, h.action, h.previous_status AS previousStatus,
      h.new_status AS newStatus, UNIX_TIMESTAMP(h.occurred_at) AS occurredAt
     FROM air_request_history h JOIN air_requests r ON r.id = h.request_id
     WHERE h.request_id = ? ${all ? '' : 'AND r.submitted_by = ?'} ORDER BY h.id DESC`,
    all ? [id] : [id, req.user.id],
  );
  if (!history.length) return res.status(404).json({ message: 'Request was not found.' });
  // An own-column grant must not reveal names from hidden duplicate submissions.
  return res.json({
    history: history.map((item) => ({
      ...item,
      actorName: !all && item.action === 'duplicate_linked' ? null : item.actorName,
      occurredAt: isoTime(item.occurredAt),
    })),
  });
});

router.patch('/:id/status', allowPermission('air.manage'), async (req, res) => {
  const id = z.coerce.number().int().positive().parse(req.params.id);
  const { status, previousStatus } = statusSchema.parse(req.body);
  const result = await transaction(async (connection) => {
    const all = hasPermission(req.user, 'air.viewAll');
    const [rows] = await connection.execute(
      `SELECT status FROM air_requests WHERE id = ? ${all ? '' : 'AND submitted_by = ?'} FOR UPDATE`,
      all ? [id] : [id, req.user.id],
    );
    const current = rows[0]?.status;
    if (!current) return 'missing';
    if (current === status) return 'unchanged';
    if (current !== previousStatus) return 'conflict';
    await connection.execute(
      'UPDATE air_requests SET status = ?, status_changed_by = ?, status_changed_at = CURRENT_TIMESTAMP(3) WHERE id = ?',
      [status, req.user.id, id],
    );
    await addHistory(connection, id, req.user, 'status_changed', current, status);
    await logActivity(req.user.id, 'air_request.status_changed', { requestId: id, from: current, to: status }, connection);
    return 'updated';
  });
  if (result === 'missing') return res.status(404).json({ message: 'Request was not found.' });
  if (result === 'conflict') return res.status(409).json({ message: 'The request status changed. Review the latest card and try again.' });
  if (result === 'updated') broadcastEvent('air_requests.changed');
  return res.sendStatus(204);
});

export default router;
