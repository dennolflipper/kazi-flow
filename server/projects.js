const express = require("express");
const jwt = require("jsonwebtoken");
require("pg").types.setTypeParser(1082, (v) => v); // keep dates as YYYY-MM-DD

// True if the user owns the project or is a member of it
const canAccess = (n) =>
  `(p.owner_id = $${n} OR EXISTS (SELECT 1 FROM project_members m WHERE m.project_id = p.id AND m.user_id = $${n}))`;

// Trimmed text, or "" if it is missing, not text, or too long
const clean = (value, max) => {
  const text = typeof value === "string" ? value.trim() : "";
  return text.length <= max ? text : "";
};

// A real calendar date in YYYY-MM-DD form
const isDate = (value) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString().startsWith(value);

module.exports = (pool) => {
  const router = express.Router();
  const fail = (res, status, error) => res.status(status).json({ error });

  function auth(req, res, next) {
    try {
      const token = (req.headers.authorization || "").split(" ")[1];
      req.userId = jwt.verify(token, process.env.JWT_SECRET).id;
      next();
    } catch {
      fail(res, 401, "Please log in");
    }
  }

  // Update columns on a task the user can access. Column names come from this file only.
  async function updateTask(req, res, changes) {
    const columns = Object.keys(changes);
    const set = columns.map((column, i) => `${column} = $${i + 1}`).join(", ");
    const n = columns.length;
    const { rows } = await pool.query(
      `UPDATE tasks t SET ${set} FROM projects p
       WHERE t.project_id = p.id AND t.id = $${n + 1} AND ${canAccess(n + 2)} RETURNING t.*`,
      [...Object.values(changes), req.params.id, req.userId]);
    if (!rows[0]) return fail(res, 404, "Task not found");
    res.json(rows[0]);
  }

  // ---------- Projects ----------
  router.get("/projects", auth, async (req, res) => {
    const { rows } = await pool.query(
      `SELECT p.* FROM projects p WHERE ${canAccess(1)} ORDER BY p.id`, [req.userId]);
    res.json(rows);
  });

  router.post("/projects", auth, async (req, res) => {
    const name = clean(req.body?.name, 100);
    if (!name) return fail(res, 400, "Project name is required (up to 100 characters)");
    const { rows } = await pool.query(
      "INSERT INTO projects (name, owner_id) VALUES ($1, $2) RETURNING *", [name, req.userId]);
    res.status(201).json(rows[0]);
  });

  router.delete("/projects/:id", auth, async (req, res) => {
    const { rows } = await pool.query(
      "DELETE FROM projects WHERE id = $1 AND owner_id = $2 RETURNING id",
      [req.params.id, req.userId]);
    if (!rows[0]) return fail(res, 403, "Only the owner can delete this project");
    res.json(rows[0]);
  });

  router.patch("/projects/:id", auth, async (req, res) => {
    const name = clean(req.body?.name, 100);
    if (!name) return fail(res, 400, "Project name is required (up to 100 characters)");
    const { rows } = await pool.query(
      "UPDATE projects SET name = $1 WHERE id = $2 AND owner_id = $3 RETURNING *",
      [name, req.params.id, req.userId]);
    if (!rows[0]) return fail(res, 403, "Only the owner can rename this project");
    res.json(rows[0]);
  });

  router.patch("/projects/:id", auth, async (req, res) => {
    const name = clean(req.body?.name, 100);
    if (!name) return fail(res, 400, "Name is required");
    const { rows } = await pool.query("UPDATE projects SET name = $1 WHERE id = $2 AND owner_id = $3 RETURNING *", [name, req.params.id, req.userId]);
    rows[0] ? res.json(rows[0]) : fail(res, 403, "Only the owner can rename");
  });
  // ---------- Dashboard ----------
  router.get("/projects/:id/stats", auth, async (req, res) => {
    const allowed = await pool.query(
      `SELECT 1 FROM projects p WHERE p.id = $1 AND ${canAccess(2)}`, [req.params.id, req.userId]);
    if (!allowed.rowCount) return fail(res, 404, "Project not found");

    // "today" is the Nairobi date, even though the online servers run on UTC
    const totals = await pool.query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE status = 'done')::int AS done,
              COUNT(*) FILTER (WHERE status <> 'done' AND priority = 'high')::int AS urgent,
              COUNT(*) FILTER (WHERE status <> 'done'
                AND deadline < (NOW() AT TIME ZONE 'Africa/Nairobi')::date)::int AS overdue
       FROM tasks WHERE project_id = $1`,
      [req.params.id]);
    const workload = await pool.query(
      `SELECT COALESCE(u.name, 'Unassigned') AS name,
              COUNT(*) FILTER (WHERE t.status <> 'done')::int AS open,
              COUNT(*) FILTER (WHERE t.status = 'done')::int AS done
       FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id
       WHERE t.project_id = $1
       GROUP BY u.id, u.name
       ORDER BY open DESC, name`,
      [req.params.id]);
    res.json({ ...totals.rows[0], workload: workload.rows });
  });

  // ---------- Comments ----------
  const canSeeTask = async (req) => (await pool.query(
    `SELECT 1 FROM tasks t JOIN projects p ON p.id = t.project_id WHERE t.id = $1 AND ${canAccess(2)}`,
    [req.params.id, req.userId])).rowCount > 0;

  router.get("/tasks/:id/comments", auth, async (req, res) => {
    if (!(await canSeeTask(req))) return fail(res, 404, "Task not found");
    const { rows } = await pool.query(
      `SELECT c.id, c.body, c.user_id, c.created_at, u.name FROM comments c
       JOIN users u ON u.id = c.user_id WHERE c.task_id = $1 ORDER BY c.id`,
      [req.params.id]);
    res.json(rows);
  });

  router.post("/tasks/:id/comments", auth, async (req, res) => {
    const body = clean(req.body?.body, 500);
    if (!body) return fail(res, 400, "Write a comment (up to 500 characters)");
    if (!(await canSeeTask(req))) return fail(res, 404, "Task not found");
    const { rows } = await pool.query(
      "INSERT INTO comments (task_id, user_id, body) VALUES ($1, $2, $3) RETURNING id",
      [req.params.id, req.userId, body]);
    res.status(201).json(rows[0]);
  });

  router.delete("/tasks/:id/comments/:commentId", auth, async (req, res) => {
    if (!(await canSeeTask(req))) return fail(res, 404, "Task not found");
    const { rows } = await pool.query(
      "DELETE FROM comments WHERE id = $1 AND task_id = $2 AND user_id = $3 RETURNING id",
      [req.params.commentId, req.params.id, req.userId]);
    if (!rows[0]) return fail(res, 403, "You can only delete your own comments");
    res.json(rows[0]);
  });

  // ---------- Members ----------
  router.get("/projects/:id/members", auth, async (req, res) => {
    const { rows } = await pool.query(
      `SELECT u.id, u.name FROM projects p
       JOIN users u ON u.id = p.owner_id
         OR u.id IN (SELECT user_id FROM project_members WHERE project_id = p.id)
       WHERE p.id = $1 AND ${canAccess(2)} ORDER BY u.name`,
      [req.params.id, req.userId]);
    res.json(rows);
  });

  router.post("/projects/:id/members", auth, async (req, res) => {
    const owned = await pool.query(
      "SELECT 1 FROM projects WHERE id = $1 AND owner_id = $2", [req.params.id, req.userId]);
    if (!owned.rows[0]) return fail(res, 403, "Only the owner can add members");
    const email = clean(req.body?.email, 255).toLowerCase();
    const found = await pool.query("SELECT id, name FROM users WHERE email = $1", [email]);
    if (!found.rows[0]) return fail(res, 404, "No user with that email");
    await pool.query(
      "INSERT INTO project_members (project_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
      [req.params.id, found.rows[0].id]);
    res.status(201).json(found.rows[0]);
  });

  router.delete("/projects/:id/members/:userId", auth, async (req, res) => {
    const owned = await pool.query(
      "SELECT 1 FROM projects WHERE id = $1 AND owner_id = $2", [req.params.id, req.userId]);
    if (!owned.rows[0]) return fail(res, 403, "Only the owner can remove members");
    const ids = [req.params.id, req.params.userId];
    const { rowCount } = await pool.query(
      "DELETE FROM project_members WHERE project_id = $1 AND user_id = $2", ids);
    if (!rowCount) return fail(res, 404, "That person is not a member");
    await pool.query(
      "UPDATE tasks SET assignee_id = NULL WHERE project_id = $1 AND assignee_id = $2", ids);
    res.json({ removed: true });
  });

  // ---------- Tasks ----------
  router.get("/projects/:id/tasks", auth, async (req, res) => {
    const { rows } = await pool.query(
      `SELECT t.* FROM tasks t JOIN projects p ON p.id = t.project_id
       WHERE p.id = $1 AND ${canAccess(2)} ORDER BY t.id`,
      [req.params.id, req.userId]);
    res.json(rows);
  });

  router.post("/projects/:id/tasks", auth, async (req, res) => {
    const title = clean(req.body?.title, 200);
    if (!title) return fail(res, 400, "Task title is required (up to 200 characters)");
    const deadline = req.body.deadline || null;
    if (deadline && !isDate(deadline)) return fail(res, 400, "Use the date format YYYY-MM-DD");
    const { rows } = await pool.query(
      `INSERT INTO tasks (project_id, title, deadline)
       SELECT p.id, $1, $2 FROM projects p WHERE p.id = $3 AND ${canAccess(4)} RETURNING *`,
      [title, deadline, req.params.id, req.userId]);
    if (!rows[0]) return fail(res, 404, "Project not found");
    res.status(201).json(rows[0]);
  });

  router.put("/tasks/:id", auth, async (req, res) => {
    const title = clean(req.body?.title, 200);
    if (!title) return fail(res, 400, "Task title is required (up to 200 characters)");
    const deadline = req.body.deadline || null;
    if (deadline && !isDate(deadline)) return fail(res, 400, "Use the date format YYYY-MM-DD");
    await updateTask(req, res, { title, deadline });
  });

  router.patch("/tasks/:id", auth, async (req, res) => {
    const status = req.body?.status;
    if (!["todo", "doing", "done"].includes(status)) return fail(res, 400, "Invalid status");
    await updateTask(req, res, { status });
  });

  router.patch("/tasks/:id/priority", auth, async (req, res) => {
    const priority = req.body?.priority;
    if (!["high", "medium", "low"].includes(priority)) return fail(res, 400, "Invalid priority");
    await updateTask(req, res, { priority });
  });

  router.patch("/tasks/:id/description", auth, async (req, res) => {
    const text = String(req.body?.description || "").trim().slice(0, 1000);
    await updateTask(req, res, { description: text || null });
  });

  router.patch("/tasks/:id/assignee", auth, async (req, res) => {
    const assignee = req.body?.userId || null;
    if (assignee) {
      // The person being assigned must belong to the task's project
      const { rows } = await pool.query(
        `SELECT 1 FROM tasks t JOIN projects p ON p.id = t.project_id
         WHERE t.id = $1 AND ${canAccess(2)}`,
        [req.params.id, assignee]);
      if (!rows[0]) return fail(res, 404, "Cannot assign this task");
    }
    await updateTask(req, res, { assignee_id: assignee });
  });

  router.delete("/tasks/:id", auth, async (req, res) => {
    const { rows } = await pool.query(
      `DELETE FROM tasks t USING projects p
       WHERE t.project_id = p.id AND t.id = $1 AND ${canAccess(2)} RETURNING t.id`,
      [req.params.id, req.userId]);
    if (!rows[0]) return fail(res, 404, "Task not found");
    res.json(rows[0]);
  });

  return router;
};





