import { useEffect, useState } from "react";
import { io } from "socket.io-client";
import Dashboard from "./Dashboard";
import Comments from "./Comments";
import ChangePassword from "./ChangePassword";

const API = (import.meta.env.VITE_API_URL || "http://localhost:5000") + "/api";
const COLUMNS = { todo: "To do", doing: "Doing", done: "Done" };

export default function Board({ user, onLogout }) {
  const [projects, setProjects] = useState([]);
  const [projectId, setProjectId] = useState("");
  const [tasks, setTasks] = useState([]);
  const [members, setMembers] = useState([]);
  const [search, setSearch] = useState("");
  const [mine, setMine] = useState(false);
  const [error, setError] = useState("");

  async function request(path, method = "GET", body) {
    try {
      const res = await fetch(API + path, {
        method,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("token")}`,
        },
        body: body && JSON.stringify(body),
      });
      if (res.status === 401) return onLogout();
      const data = await res.json();
      if (!res.ok) return setError(data.error);
      setError("");
      return data;
    } catch {
      setError("Cannot reach the server");
    }
  }

  useEffect(() => {
    request("/projects").then((data) => {
      if (!data) return;
      setProjects(data);
      if (data[0]) setProjectId(data[0].id);
    });
  }, []);

  useEffect(() => {
    setTasks([]);
    if (projectId) request(`/projects/${projectId}/tasks`).then((d) => d && setTasks(d));
  }, [projectId]);

  useEffect(() => {
    const socket = io(import.meta.env.VITE_API_URL || "http://localhost:5000", { auth: { token: localStorage.getItem("token") } });
    socket.on("changed", () => {
      request("/projects").then((d) => {
        if (!d) return;
        setProjects(d);
        setProjectId((current) => d.some((p) => p.id === current) ? current : d[0]?.id || "");
      });
      if (projectId) request(`/projects/${projectId}/tasks`).then((d) => d && setTasks(d));
    });
    return () => socket.disconnect();
  }, [projectId]);

  useEffect(() => {
    setMembers([]);
    if (projectId) request(`/projects/${projectId}/members`).then((d) => d && setMembers(d));
  }, [projectId, tasks]);

  async function addProject(e) {
    e.preventDefault();
    const form = e.target;
    const project = await request("/projects", "POST", Object.fromEntries(new FormData(form)));
    if (!project) return;
    setProjects([...projects, project]);
    setProjectId(project.id);
    form.reset();
  }

  async function addTask(e) {
    e.preventDefault();
    const form = e.target;
    const task = await request(`/projects/${projectId}/tasks`, "POST", Object.fromEntries(new FormData(form)));
    if (!task) return;
    setTasks([...tasks, task]);
    form.reset();
  }

  async function removeTask(id) {
    if (!window.confirm("Delete this task?")) return;
    const removed = await request(`/tasks/${id}`, "DELETE");
    if (removed) setTasks(tasks.filter((t) => t.id !== id));
  }

  async function addMember(e) {
    e.preventDefault();
    const form = e.target;
    const member = await request(`/projects/${projectId}/members`, "POST", Object.fromEntries(new FormData(form)));
    if (!member) return;
    window.alert(`${member.name} can now access this project`);
    form.reset();
  }

  async function removeProject() {
    if (!window.confirm("Delete this project and all its tasks?")) return;
    const removed = await request(`/projects/${projectId}`, "DELETE");
    if (!removed) return;
    const left = projects.filter((p) => p.id !== projectId);
    setProjects(left);
    setProjectId(left[0]?.id || "");
  }

  async function assignTask(id, userId) {
    const updated = await request(`/tasks/${id}/assignee`, "PATCH", { userId });
    if (updated) setTasks(tasks.map((t) => (t.id === id ? updated : t)));
  }

  async function editTask(task) {
    const title = window.prompt("Task title", task.title);
    if (title === null) return;
    const deadline = window.prompt("Deadline (YYYY-MM-DD, leave empty for none)", task.deadline || "");
    if (deadline === null) return;
    const updated = await request(`/tasks/${task.id}`, "PUT", { title, deadline });
    if (updated) setTasks(tasks.map((t) => (t.id === task.id ? updated : t)));
  }

  async function setPriority(id, priority) {
    const updated = await request(`/tasks/${id}/priority`, "PATCH", { priority });
    if (updated) setTasks(tasks.map((t) => (t.id === id ? updated : t)));
  }

  async function editNotes(task) {
    const description = window.prompt("Task notes", task.description || "");
    if (description === null) return;
    const updated = await request(`/tasks/${task.id}/description`, "PATCH", { description });
    if (updated) setTasks(tasks.map((t) => (t.id === task.id ? updated : t)));
  }

  async function removeMember(member) {
    if (!window.confirm(`Remove ${member.name} from this project?`)) return;
    const done = await request(`/projects/${projectId}/members/${member.id}`, "DELETE");
    if (!done) return;
    setTasks(tasks.map((t) => (t.assignee_id === member.id ? { ...t, assignee_id: null } : t)));
  }

  async function renameProject() {
    const current = projects.find((p) => p.id === projectId);
    const name = window.prompt("New project name", current?.name || "");
    if (name === null) return;
    const updated = await request(`/projects/${projectId}`, "PATCH", { name });
    if (updated) setProjects(projects.map((p) => (p.id === updated.id ? updated : p)));
  }

  async function moveTask(id, status) {
    const updated = await request(`/tasks/${id}`, "PATCH", { status });
    if (updated) setTasks(tasks.map((t) => (t.id === id ? updated : t)));
  }

  return (
    <main className="board">
      <h1>Kazi Flow</h1>
      <p>Welcome, {user.name}! <button onClick={onLogout}>Log out</button></p>
      <ChangePassword />
      {error && <p className="error">{error}</p>}

      <form className="row" onSubmit={addProject}>
        <select value={projectId} onChange={(e) => setProjectId(Number(e.target.value))}>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <input name="name" placeholder="New project name" required />
        <button>Add project</button>
        {projectId && <button type="button" onClick={renameProject}>Rename</button>}
        {projectId && <button type="button" onClick={async () => {
          const name = window.prompt("New project name");
          const p = name && await request(`/projects/${projectId}`, "PATCH", { name });
          if (p) setProjects(projects.map((x) => (x.id === p.id ? p : x)));
        }}>Rename</button>}
        {projectId && <button type="button" onClick={removeProject}>Delete project</button>}
      </form>

      {projectId && (
        <form className="row" onSubmit={addMember}>
          <input name="email" type="email" placeholder="Teammate's email" required />
          <button>Add member</button>
        </form>
      )}

      {projectId && (
        <form className="row" onSubmit={addTask}>
          <input name="title" placeholder="New task" required />
          <input name="deadline" type="date" />
          <button>Add task</button>
        </form>
      )}

      <p>
        <progress value={tasks.filter((t) => t.status === "done").length} max={tasks.length || 1} />{" "}
        {tasks.filter((t) => t.status === "done").length} of {tasks.length} done
      </p>

      <input type="search" placeholder="Search tasks" value={search} onChange={(e) => setSearch(e.target.value)} />

      <label style={{ display: "block", marginTop: 8 }}>
        <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> My tasks only
      </label>

      <p>My tasks: {tasks.filter((t) => t.assignee_id === user.id).length}</p>

      {!projectId && <p>Create a project above to start adding tasks.</p>}

      {members.length > 0 && (
        <p>
          Team:{" "}
          {members.map((m) => (
            <span key={m.id} style={{ marginRight: 8 }}>
              {m.name}
              {m.id !== user.id && projects.find((p) => p.id === projectId)?.owner_id === user.id && (
                <button type="button" className="link" title={`Remove ${m.name}`} onClick={() => removeMember(m)}>Remove</button>
              )}
            </span>
          ))}
        </p>
      )}

      {projectId && <Dashboard projectId={projectId} tasks={tasks} request={request} />}

      <div className="columns">
        {Object.entries(COLUMNS).map(([key, label]) => (
          <section key={key}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const id = Number(e.dataTransfer.getData("text/plain"));
              if (tasks.some((t) => t.id === id && t.status !== key)) moveTask(id, key);
            }}>
            <h2>{label}</h2>
            {tasks.filter((t) => t.status === key && (!mine || t.assignee_id === user.id) && t.title.toLowerCase().includes(search.toLowerCase())).sort((a, b) => (a.deadline || "9999").localeCompare(b.deadline || "9999")).map((t) => (
              <article key={t.id} className={t.priority} draggable style={{ cursor: "grab" }}
                onDragStart={(e) => e.dataTransfer.setData("text/plain", t.id)}>
                <strong>{t.title}</strong>
                {t.description && <small className="note">{t.description}</small>}
                {t.deadline && (t.status !== "done" && t.deadline < new Date().toLocaleDateString("en-CA")
                  ? <small className="overdue">Overdue: {t.deadline}</small>
                  : <small>Due {t.deadline}</small>)}
                <select value={t.assignee_id || ""} onChange={(e) => assignTask(t.id, Number(e.target.value) || null)}>
                  <option value="">Unassigned</option>
                  {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
                <select value={t.priority} onChange={(e) => setPriority(t.id, e.target.value)}>
                  <option value="high">High priority</option>
                  <option value="medium">Medium priority</option>
                  <option value="low">Low priority</option>
                </select>
                <select value={t.status} onChange={(e) => moveTask(t.id, e.target.value)}>
                  {Object.entries(COLUMNS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <button onClick={() => editTask(t)}>Edit</button>
                <button className="notes" onClick={() => editNotes(t)}>Notes</button>
                <button onClick={() => removeTask(t.id)}>Delete</button>
                <Comments task={t} user={user} request={request} />
              </article>
            ))}
          </section>
        ))}
      </div>
    </main>
  );
}























