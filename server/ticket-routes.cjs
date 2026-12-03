
'use strict';

const express = require('express');

module.exports = function createTicketRoutes({
  pool,
  requireAuth,
  writeRoles,
  audit
}) {
  const router = express.Router();

  router.use(requireAuth);

  const allowedStatuses = ['Open', 'In Progress', 'Resolved'];
  const allowedPriorities = ['Low', 'Medium', 'High', 'Critical'];
  const allowedActivities = ['Comment', 'Feedback'];

  const validId = value =>
    /^\d+$/.test(String(value)) && Number(value) > 0 &&
    Number.isSafeInteger(Number(value));

  const clean = (value, max = 2000) =>
    typeof value === 'string' ? value.trim().slice(0, max) : '';

  // Operations queue
  router.get('/queue', async (req, res, next) => {
    try {
      const [rows] = await pool.query(`
        SELECT
          ticket_id, subject, description, category,
          priority, status, assigned_to, created_by,
          created_at, updated_at, resolved_at, resolution_notes
        FROM nexus_hybrid_tickets
        ORDER BY
          CASE status
            WHEN 'Open' THEN 1
            WHEN 'In Progress' THEN 2
            ELSE 3
          END,
          CASE priority
            WHEN 'Critical' THEN 1
            WHEN 'High' THEN 2
            WHEN 'Medium' THEN 3
            ELSE 4
          END,
          created_at ASC
        LIMIT 200
      `);

      res.json({ rows });
    } catch (err) {
      next(err);
    }
  });

  // Summary statistics
  router.get('/reports', async (req, res, next) => {
    try {
      const [[summary]] = await pool.query(`
        SELECT
          COUNT(*) AS total,
          SUM(status = 'Open') AS open_count,
          SUM(status = 'In Progress') AS in_progress,
          SUM(status = 'Resolved') AS resolved,
          SUM(priority = 'Critical') AS critical,
          SUM(assigned_to IS NULL) AS unassigned
        FROM nexus_hybrid_tickets
      `);

      res.json({ summary });
    } catch (err) {
      next(err);
    }
  });

  // Ticket activity and feedback history
  router.get('/:id/activity', async (req, res, next) => {
    try {
      if (!validId(req.params.id)) {
        return res.status(400).json({ error: 'Invalid ticket ID' });
      }

      const [rows] = await pool.execute(`
        SELECT activity_id, ticket_id, user_id,
               activity_type, message, created_at
        FROM nexus_hybrid_ticket_activity
        WHERE ticket_id = ?
        ORDER BY created_at DESC
        LIMIT 200
      `, [req.params.id]);

      res.json({ rows });
    } catch (err) {
      next(err);
    }
  });

  // Add comments and feedback
  router.post('/:id/activity', async (req, res, next) => {
    try {
      if (!validId(req.params.id)) {
        return res.status(400).json({ error: 'Invalid ticket ID' });
      }

      const type = req.body?.type;
      const message = clean(req.body?.message);

      if (!allowedActivities.includes(type) || !message) {
        return res.status(400).json({ error: 'Invalid activity' });
      }

      const [result] = await pool.execute(`
        INSERT INTO nexus_hybrid_ticket_activity
          (ticket_id, user_id, activity_type, message)
        VALUES (?, ?, ?, ?)
      `, [req.params.id, req.user.id, type, message]);

      await audit(req, 'TICKET_ACTIVITY_ADDED', req.params.id);

      res.status(201).json({ ok: true, id: result.insertId });
    } catch (err) {
      next(err);
    }
  });

  // Manage ticket priority, assignment, and resolution
  router.patch('/:id/manage', writeRoles, async (req, res, next) => {
    try {
      if (!validId(req.params.id)) {
        return res.status(400).json({ error: 'Invalid ticket ID' });
      }

      const updates = [];
      const values = [];

      if (req.body?.status !== undefined) {
        if (!allowedStatuses.includes(req.body.status)) {
          return res.status(400).json({ error: 'Invalid status' });
        }
        updates.push('status = ?');
        values.push(req.body.status);

        updates.push(
          req.body.status === 'Resolved'
            ? 'resolved_at = CURRENT_TIMESTAMP'
            : 'resolved_at = NULL'
        );
      }

      if (req.body?.priority !== undefined) {
        if (!allowedPriorities.includes(req.body.priority)) {
          return res.status(400).json({ error: 'Invalid priority' });
        }
        updates.push('priority = ?');
        values.push(req.body.priority);
      }

      if (req.body?.category !== undefined) {
        const category = clean(req.body.category, 60);
        if (!category) {
          return res.status(400).json({ error: 'Invalid category' });
        }
        updates.push('category = ?');
        values.push(category);
      }

      if (req.body?.assigned_to !== undefined) {
        const assigned = req.body.assigned_to;
        if (assigned !== null && !validId(assigned)) {
          return res.status(400).json({ error: 'Invalid technician ID' });
        }
        updates.push('assigned_to = ?');
        values.push(assigned);
      }

      if (req.body?.resolution_notes !== undefined) {
        updates.push('resolution_notes = ?');
        values.push(clean(req.body.resolution_notes, 4000));
      }

      if (!updates.length) {
        return res.status(400).json({ error: 'No valid changes provided' });
      }

      values.push(req.params.id);

      const [result] = await pool.execute(
        `UPDATE nexus_hybrid_tickets
         SET ${updates.join(', ')}
         WHERE ticket_id = ?`,
        values
      );

      if (!result.affectedRows) {
        return res.status(404).json({ error: 'Ticket not found' });
      }

      await audit(req, 'TICKET_MANAGED', req.params.id);

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
};
