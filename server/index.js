require("dotenv").config();
const express = require("express");
const cors = require("cors");
const http = require("http");
const jwt = require("jsonwebtoken");
const { Server } = require("socket.io");
const { Pool } = require("pg");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: process.env.CLIENT_URL || "http://localhost:5173" } });
const PORT = process.env.PORT || 5000;
const pool = new Pool(process.env.DATABASE_URL ? { connectionString: process.env.DATABASE_URL } : {});

// Only logged-in users can listen for updates
io.use((socket, next) => {
  try {
    jwt.verify(socket.handshake.auth.token, process.env.JWT_SECRET);
    next();
  } catch {
    next(new Error("Please log in"));
  }
});

app.use(cors());
app.use(express.json());

// After any successful change, tell open boards to reload
app.use("/api", (req, res, next) => {
  res.on("finish", () => {
    const isChange = req.method !== "GET" && !req.originalUrl.startsWith("/api/auth");
    if (isChange && res.statusCode < 400) io.emit("changed");
  });
  next();
});

const { rateLimit } = require("express-rate-limit");
app.set("trust proxy", 1); // Render sits in front of the app
app.use("/api/auth", rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: { error: "Too many attempts. Try again in 15 minutes." },
}));
app.use("/api/auth", require("./auth")(pool));
app.use("/api", require("./projects")(pool));

app.get("/api/health", (req, res) => {
  res.json({ message: "Kazi Flow server is running" });
});

pool
  .query("SELECT NOW()")
  .then(() => {
    console.log("PostgreSQL connected");
    server.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
  })
  .catch((err) => console.error("Connection failed:", err.message || err.code));


