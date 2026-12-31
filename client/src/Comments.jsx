import { useEffect, useState } from "react";

export default function Comments({ task, user, request }) {
  const [open, setOpen] = useState(false);
  const [comments, setComments] = useState([]);
  const path = `/tasks/${task.id}/comments`;

  async function load() {
    const data = await request(path);
    if (data) setComments(data);
  }

  // Reload when opened, and when a live update refreshes the task
  useEffect(() => {
    if (open) load();
  }, [open, task]);

  async function addComment(e) {
    e.preventDefault();
    const form = e.target;
    const saved = await request(path, "POST", Object.fromEntries(new FormData(form)));
    if (!saved) return;
    form.reset();
    load();
  }

  async function removeComment(id) {
    if (!window.confirm("Delete this comment?")) return;
    if (await request(`${path}/${id}`, "DELETE")) load();
  }

  return (
    <div className="comments">
      <button type="button" onClick={() => setOpen(!open)}>
        {open ? "Hide comments" : "Comments"}
      </button>
      {open && (
        <>
          {comments.length === 0 && <p>No comments yet.</p>}
          {comments.map((c) => (
            <p key={c.id}>
              <strong>{c.name}</strong>{" "}
              <span>{new Date(c.created_at).toLocaleString("en-KE", { dateStyle: "medium", timeStyle: "short" })}</span>
              <br />
              {c.body}
              {c.user_id === user.id && (
                <button type="button" onClick={() => removeComment(c.id)}>Delete comment</button>
              )}
            </p>
          ))}
          <form onSubmit={addComment}>
            <input name="body" placeholder="Write a comment" maxLength={500} required />
            <button>Post</button>
          </form>
        </>
      )}
    </div>
  );
}
