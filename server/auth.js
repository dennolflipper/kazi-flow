const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

module.exports = (pool) => {
  const router = express.Router();
  const createToken = (id) =>
    jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: "7d" });

  router.post("/register", async (req, res) => {
    const { name, email, password } = req.body || {};
    if (![name, email, password].every((v) => typeof v === "string" && v.trim()) || password.length < 8 || name.length > 100 || email.length > 255) {
      return res.status(400).json({ error: "Name, email and a password of 8+ characters are required" });
    }
    try {
      const hash = await bcrypt.hash(password, 10);
      const { rows } = await pool.query(
        "INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email",
        [name.trim(), email.trim().toLowerCase(), hash]
      );
      res.status(201).json({ user: rows[0], token: createToken(rows[0].id) });
    } catch (err) {
      if (err.code === "23505") {
        return res.status(409).json({ error: "That email is already registered" });
      }
      console.error(err.message);
      res.status(500).json({ error: "Something went wrong" });
    }
  });

  router.post("/login", async (req, res) => {
    const { email, password } = req.body || {};
    if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
      return res.status(400).json({ error: "Email and password are required" });
    }
    try {
      const { rows } = await pool.query(
        "SELECT * FROM users WHERE email = $1",
        [email.trim().toLowerCase()]
      );
      const user = rows[0];
      if (!user || !(await bcrypt.compare(password, user.password_hash))) {
        return res.status(401).json({ error: "Wrong email or password" });
      }
      res.json({
        user: { id: user.id, name: user.name, email: user.email },
        token: createToken(user.id),
      });
    } catch (err) {
      console.error(err.message);
      res.status(500).json({ error: "Something went wrong" });
    }
  });

  router.put("/password", async (req, res) => {
    let userId;
    try {
      userId = jwt.verify((req.headers.authorization || "").split(" ")[1], process.env.JWT_SECRET).id;
    } catch {
      return res.status(401).json({ error: "Please log in" });
    }
    const { currentPassword, newPassword } = req.body || {};
    if (typeof currentPassword !== "string" || typeof newPassword !== "string" || newPassword.length < 8) {
      return res.status(400).json({ error: "The new password needs 8+ characters" });
    }
    const { rows } = await pool.query("SELECT password_hash FROM users WHERE id = $1", [userId]);
    if (!rows[0] || !(await bcrypt.compare(currentPassword, rows[0].password_hash))) {
      return res.status(400).json({ error: "Current password is wrong" });
    }
    const hash = await bcrypt.hash(newPassword, 10);
    await pool.query("UPDATE users SET password_hash = $1 WHERE id = $2", [hash, userId]);
    res.json({ message: "Password changed" });
  });

  return router;
};


