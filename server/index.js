require("dotenv").config();
const express = require("express");
const cors = require("cors");
const http = require("http");
const jwt = require("jsonwebtoken");
const { Server } = require("socket.io");
const { Pool } = require("pg");
const { rateLimit } = require("express-rate-limit");

if (!process.env.JWT_SECRET) {
  console.error("JWT_SECRET is missing. Add it to server/.env");
  process.exit(1);
}

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: process.env.CLIENT_URL || "http://localhost:5173" } });
const PORT = process.env.PORT || 5000;
const pool = new Pool(process.env.DATABASE_URL ? { connectionString: process.env.DATABASE_URL } : {});

// Without this, a dropped idle connection would crash the server
pool.on("error", (err) => console.error("Database connection error:", err.message));

const userIdFrom = (token) => jwt.verify(token, process.env.JWT_SECRET).id;

// Each logged-in user joins a private room
io.use((socket, next) => {
  try {
    socket.userId = userIdFrom(socket.handshake.auth.token);
    next();
  } catch {
    next(new Error("Please log in"));
  }
});
io.on("connection", (socket) => socket.join(`user:${socket.userId}`));

// Who belongs to the project this request is about?
async function projectUsers(path) {
  const match = path.match(/^\/(projects|tasks)\/(\d+)/);
  if (!match) return [];
  const project = match[1] === "projects" ? "$1" : "(SELECT project_id FROM tasks WHERE id = $1)";
  try {
    const { rows } = await pool.query(
      `SELECT owner_id AS id FROM projects WHERE id = ${project}
       UNION SELECT user_id FROM project_members WHERE project_id = ${project}`,
      [match[2]]);
    return rows.map((r) => r.id);
  } catch {
    return [];
  }
}

app.set("trust proxy", 1); // Render sits in front of the app
app.use(cors());
app.use(express.json({ limit: "20kb" }));

app.get("/api/health", (req, res) => {
  res.json({ message: "Kazi Flow server is running" });
});

app.use("/api/auth", rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: { error: "Too many attempts. Try again in 15 minutes." },
}));
app.use("/api/auth", require("./auth")(pool));

// After a successful change, notify only the people involved
app.use("/api", async (req, res, next) => {
  if (req.method === "GET") return next();
  let actor;
  try {
    actor = userIdFrom((req.headers.authorization || "").split(" ")[1]);
  } catch {
    return next(); // the route will reject this request
  }
  const path = req.path;
  const before = await projectUsers(path); // needed for deletes
  res.on("finish", async () => {
    if (res.statusCode >= 400) return;
    const after = await projectUsers(path); // needed for new members
    const ids = new Set([actor, ...before, ...after]);
    io.to([...ids].map((id) => `user:${id}`)).emit("changed");
  });
  next();
});

app.use("/api", require("./projects")(pool));

// One place for unexpected errors, so users never see internal details
app.use((err, req, res, next) => {
  // 22xxx: PostgreSQL rejected the input (bad number, bad date and so on)
  const badInput = err.code?.startsWith("22") || err.status === 400;
  if (!badInput) console.error(err.message);
  res.status(badInput ? 400 : 500).json({ error: badInput ? "Invalid input" : "Something went wrong" });
});

pool
  .query("SELECT NOW()")
  .then(() => {
    console.log("PostgreSQL connected");
    server.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error("Connection failed:", err.message || err.code);
    process.exit(1);
  });
