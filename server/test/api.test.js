const test = require("node:test");
const assert = require("node:assert");

const API = "http://localhost:5000/api";

async function call(path, method = "GET", body, token) {
  const res = await fetch(API + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}

async function newUser(name) {
  const email = `${name}-${Date.now()}@example.com`;
  const res = await call("/auth/register", "POST", { name, email, password: "password123" });
  assert.strictEqual(res.status, 201);
  return res.data.token;
}

test("projects need a login", async () => {
  assert.strictEqual((await call("/projects")).status, 401);
});

test("tasks are private to their project", async () => {
  const owner = await newUser("owner");
  const stranger = await newUser("stranger");

  const project = (await call("/projects", "POST", { name: "Test project" }, owner)).data;
  const task = await call(`/projects/${project.id}/tasks`, "POST", { title: "Secret task" }, owner);
  assert.strictEqual(task.status, 201);

  const seen = await call(`/projects/${project.id}/tasks`, "GET", undefined, stranger);
  assert.deepStrictEqual(seen.data, []);

  const moved = await call(`/tasks/${task.data.id}`, "PATCH", { status: "done" }, stranger);
  assert.strictEqual(moved.status, 404);

  const removed = await call(`/projects/${project.id}`, "DELETE", undefined, owner);
  assert.strictEqual(removed.status, 200);
});

test("task features work and bad input is rejected", async () => {
  const owner = await newUser("features");
  const project = (await call("/projects", "POST", { name: "Feature test" }, owner)).data;
  const tasks = `/projects/${project.id}/tasks`;

  assert.strictEqual((await call(tasks, "POST", { title: "x".repeat(201) }, owner)).status, 400);
  assert.strictEqual((await call(tasks, "POST", { title: "Bad date", deadline: "2026-02-30" }, owner)).status, 400);
  assert.strictEqual((await call("/projects/abc/tasks", "GET", undefined, owner)).status, 400);

  const id = (await call(tasks, "POST", { title: "Plan" }, owner)).data.id;
  const high = await call(`/tasks/${id}/priority`, "PATCH", { priority: "high" }, owner);
  assert.strictEqual(high.data.priority, "high");
  const stranger = await call(`/tasks/${id}/assignee`, "PATCH", { userId: 999999 }, owner);
  assert.strictEqual(stranger.status, 404);

  assert.strictEqual((await call(`/projects/${project.id}`, "DELETE", undefined, owner)).status, 200);
});

test("only project users can read and write comments", async () => {
  const owner = await newUser("commenter");
  const outsider = await newUser("outsider");
  const project = (await call("/projects", "POST", { name: "Comment test" }, owner)).data;
  const task = (await call(`/projects/${project.id}/tasks`, "POST", { title: "Talk" }, owner)).data;
  const path = `/tasks/${task.id}/comments`;

  assert.strictEqual((await call(path, "POST", { body: "Hello" }, owner)).status, 201);
  assert.strictEqual((await call(path, "GET", undefined, owner)).data[0].body, "Hello");
  assert.strictEqual((await call(path, "GET", undefined, outsider)).status, 404);
  assert.strictEqual((await call(path, "POST", { body: "Spam" }, outsider)).status, 404);

  await call(`/projects/${project.id}`, "DELETE", undefined, owner);
});
