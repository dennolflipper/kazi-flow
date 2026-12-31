import { useState } from "react";

const API = (import.meta.env.VITE_API_URL || "http://localhost:5000") + "/api/auth";

export default function ChangePassword() {
  const [message, setMessage] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    const form = e.target;
    try {
      const res = await fetch(`${API}/password`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("token")}`,
        },
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      const data = await res.json();
      setMessage(data.message || data.error);
      if (res.ok) form.reset();
    } catch {
      setMessage("Cannot reach the server");
    }
  }

  return (
    <details style={{ marginBottom: 16 }}>
      <summary style={{ cursor: "pointer" }}>Change password</summary>
      <form className="row" onSubmit={handleSubmit} style={{ marginTop: 8 }}>
        <input name="currentPassword" type="password" placeholder="Current password" required />
        <input name="newPassword" type="password" placeholder="New password" minLength={8} required />
        <button>Save</button>
      </form>
      {message && <p>{message}</p>}
    </details>
  );
}
