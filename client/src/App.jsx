import { useState } from "react";
import Board from "./Board";

const API = (import.meta.env.VITE_API_URL || "http://localhost:5000") + "/api/auth";

export default function App() {
  const [isSignUp, setIsSignUp] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem("user")));

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    const body = Object.fromEntries(new FormData(e.target));
    try {
      const res = await fetch(`${API}/${isSignUp ? "register" : "login"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) return setError(data.error);
      localStorage.setItem("token", data.token);
      localStorage.setItem("user", JSON.stringify(data.user));
      setUser(data.user);
    } catch {
      setError("Cannot reach the server");
    }
  }

  function logout() {
    localStorage.clear();
    setUser(null);
  }

  if (user) return <Board user={user} onLogout={logout} />;

  return (
    <main>
      <h1>Kazi Flow</h1>
      <form onSubmit={handleSubmit}>
        {isSignUp && <input name="name" placeholder="Name" required />}
        <input name="email" type="email" placeholder="Email" required />
        <input name="password" type={showPassword ? "text" : "password"} placeholder="Password" minLength={8} required />
        <label><input type="checkbox" checked={showPassword} onChange={() => setShowPassword(!showPassword)} /> Show password</label>
        {error && <p className="error">{error}</p>}
        <button>{isSignUp ? "Sign up" : "Log in"}</button>
      </form>
      <button className="link" onClick={() => { setIsSignUp(!isSignUp); setError(""); }}>
        {isSignUp ? "I already have an account" : "Create an account"}
      </button>
    </main>
  );
}



