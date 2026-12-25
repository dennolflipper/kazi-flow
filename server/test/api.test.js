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
