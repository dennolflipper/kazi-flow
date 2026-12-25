# Kazi Flow

A full-stack project management tool with shared projects and real-time task boards.

**Live app:** https://kazi-flow-delta.vercel.app

**API health check:** https://kazi-flow.onrender.com/api/health

> The free server sleeps when idle, so the first request can take about a minute.

![Kazi Flow board](board.png)

## Features
- Sign up and log in (hashed passwords, JWT)
- Projects with team members
- Tasks with deadlines in To do, Doing and Done columns
- Progress tracking
- Real-time updates with Socket.IO
- Assign tasks to team members
- Drag and drop between columns
- Rate-limited login and sign-up
- API tests (`cd server`, then `node --test test/api.test.js` with the server running)
- Assign tasks to team members
- Drag and drop between columns
- Rate-limited login and sign-up
- API tests (`cd server`, then `node --test test/api.test.js` with the server running)

## Tech stack
- **Front end:** React, Vite, Tailwind CSS
- **Back end:** Node.js, Express, Socket.IO
- **Database:** PostgreSQL
- **Hosting:** Vercel, Render, Neon

## Run it locally
1. Create a PostgreSQL database and load the tables:
   `psql -U postgres -d kaziflow -f server/schema.sql`
2. Create `server/.env` with `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`,
   `PGDATABASE` and `JWT_SECRET`.
3. Start the server: `cd server`, `npm install`, `node index.js`
4. Start the front end: `cd client`, `npm install`, `npm run dev`




