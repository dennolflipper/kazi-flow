const express = require("express");
const jwt = require("jsonwebtoken");
require("pg").types.setTypeParser(1082, (v) => v);

// True if the user owns the project or is a member of it
const canAccess = (n) =>
  `(p.owner_id = $${n} OR EXISTS (SELECT 1 FROM project_members m WHERE m.project_id = p.id AND m.user_id = $${n}))`;

module.exports = (pool) => {
  const router = express.Router();

  function auth(req, res, next) {
    try {
      const token = (req.headers.authorization || "").split(" ")[1];
      req.userId = jwt.verify(token, process.env.JWT_SECRET).id;
      next();
    } catch {
      res.status(401).json({ error: "Please log in" });
    }
  }

  router.get("/projects", auth, async (req, res) => {
    const { rows } = await pool.query(
      `SELECT p.* FROM projects p WHERE ${canAccess(1)} ORDER BY p.id`, [req.userId]);
    res.json(rows);
  });

  router.post("/projects", auth, async (req, res) => {
    const name = req.body?.name?.trim();
    if (!name) return res.status(400).json({ error: "Project name is required" });
    const { rows } = await pool.query(
      "INSERT INTO projects (name, owner_id) VALUES ($1, $2) RETURNING *", [name, req.userId]);
    res.status(201).json(rows[0]);
  });

  router.post("/projects/:id/members", auth, async (req, res) => {
    const owned = await pool.query(
      "SELECT 1 FROM projects WHERE id = $1 AND owner_id = $2", [req.params.id, req.userId]);
    if (!owned.rows[0]) return res.status(403).json({ error: "Only the owner can add members" });
    const found = await pool.query(
      "SELECT id, name FROM users WHERE email = $1", [(req.body?.email || "").trim().toLowerCase()]);
    if (!found.rows[0]) return res.status(404).json({ error: "No user with that email" });
    await pool.query(
      "INSERT INTO project_members (project_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
      [req.params.id, found.rows[0].id]);
    res.status(201).json(found.rows[0]);
  });

  router.get("/projects/:id/tasks", auth, async (req, res) => {
    const { rows } = await pool.query(
      `SELECT t.* FROM tasks t JOIN projects p ON p.id = t.project_id WHERE p.id = $1 AND ${canAccess(2)} ORDER BY t.id`,
      [req.params.id, req.userId]);
    res.json(rows);
  });

  router.post("/projects/:id/tasks", auth, async (req, res) => {
    const title = req.body?.title?.trim();
    if (!title) return res.status(400).json({ error: "Task title is required" });
    const { rows } = await pool.query(
      `INSERT INTO tasks (project_id, title, deadline) SELECT p.id, $1, $2 FROM projects p WHERE p.id = $3 AND ${canAccess(4)} RETURNING *`,
      [title, req.body.deadline || null, req.params.id, req.userId]);
    if (!rows[0]) return res.status(404).json({ error: "Project not found" });
    res.status(201).json(rows[0]);
  });

  router.patch("/tasks/:id", auth, async (req, res) => {
    const status = req.body?.status;
    if (!["todo", "doing", "done"].includes(status)) {
      return res.status(400).json({ error: "Invalid status" });
    }
    const { rows } = await pool.query(
      `UPDATE tasks t SET status = $1 FROM projects p WHERE t.project_id = p.id AND t.id = $2 AND ${canAccess(3)} RETURNING t.*`,
      [status, req.params.id, req.userId]);
    if (!rows[0]) return res.status(404).json({ error: "Task not found" });
    res.json(rows[0]);
  });

  router.delete("/tasks/:id", auth, async (req, res) => {
    const { rows } = await pool.query(
      `DELETE FROM tasks t USING projects p WHERE t.project_id = p.id AND t.id = $1 AND ${canAccess(2)} RETURNING t.id`,
      [req.params.id, req.userId]);
    if (!rows[0]) return res.status(404).json({ error: "Task not found" });
    res.json(rows[0]);
  });

  router.delete("/projects/:id", auth, async (req, res) => {
    const { rows } = await pool.query(
      "DELETE FROM projects WHERE id = $1 AND owner_id = $2 RETURNING id",
      [req.params.id, req.userId]);
    if (!rows[0]) return res.status(403).json({ error: "Only the owner can delete this project" });
    res.json(rows[0]);
  });

  router.get("/projects/:id/members", auth, async (req, res) => {
    const { rows } = await pool.query(
      `SELECT u.id, u.name FROM users u JOIN projects p ON p.id = $1 WHERE ${canAccess(2)} AND (u.id = p.owner_id OR EXISTS (SELECT 1 FROM project_members x WHERE x.project_id = p.id AND x.user_id = u.id)) ORDER BY u.name`,
      [req.params.id, req.userId]);
    res.json(rows);
  });

  router.patch("/tasks/:id/assignee", auth, async (req, res) => {
    const { rows } = await pool.query(
      `UPDATE tasks t SET assignee_id = $1::int FROM projects p WHERE t.project_id = p.id AND t.id = $2 AND ${canAccess(3)} AND ($1::int IS NULL OR p.owner_id = $1::int OR EXISTS (SELECT 1 FROM project_members x WHERE x.project_id = p.id AND x.user_id = $1::int)) RETURNING t.*`,
      [req.body?.userId || null, req.params.id, req.userId]);
    if (!rows[0]) return res.status(404).json({ error: "Cannot assign this task" });
    res.json(rows[0]);
  });

  router.put("/tasks/:id", auth, async (req, res) => {
    const title = req.body?.title?.trim();
    if (!title) return res.status(400).json({ error: "Task title is required" });
    const deadline = req.body.deadline || null;
    if (deadline && !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) {
      return res.status(400).json({ error: "Use the date format YYYY-MM-DD" });
    }
    const { rows } = await pool.query(
      `UPDATE tasks t SET title = $1, deadline = $2 FROM projects p WHERE t.project_id = p.id AND t.id = $3 AND ${canAccess(4)} RETURNING t.*`,
      [title, deadline, req.params.id, req.userId]);
    if (!rows[0]) return res.status(404).json({ error: "Task not found" });
    res.json(rows[0]);
  });

  router.patch("/tasks/:id/priority", auth, async (req, res) => {
    const priority = req.body?.priority;
    if (!["high", "medium", "low"].includes(priority)) {
      return res.status(400).json({ error: "Invalid priority" });
    }
    const { rows } = await pool.query(
      `UPDATE tasks t SET priority = $1 FROM projects p WHERE t.project_id = p.id AND t.id = $2 AND ${canAccess(3)} RETURNING t.*`,
      [priority, req.params.id, req.userId]);
    if (!rows[0]) return res.status(404).json({ error: "Task not found" });
    res.json(rows[0]);
  });

  router.patch("/tasks/:id/description", auth, async (req, res) => {
    const description = String(req.body?.description || "").trim().slice(0, 1000);
    const { rows } = await pool.query(
      `UPDATE tasks t SET description = $1 FROM projects p WHERE t.project_id = p.id AND t.id = $2 AND ${canAccess(3)} RETURNING t.*`,
      [description || null, req.params.id, req.userId]);
    if (!rows[0]) return res.status(404).json({ error: "Task not found" });
    res.json(rows[0]);
  });

  return router;
};





