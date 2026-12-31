import { useEffect, useState } from "react";

export default function Dashboard({ projectId, tasks, request }) {
  const [stats, setStats] = useState(null);

  // Reload when the project changes or any task changes
  useEffect(() => {
    let current = true;
    setStats(null);
    request(`/projects/${projectId}/stats`).then((d) => current && d && setStats(d));
    return () => { current = false; };
  }, [projectId, tasks]);

  if (!stats) return null;
  const percent = stats.total ? Math.round((stats.done / stats.total) * 100) : 0;

  return (
    <details className="dashboard">
      <summary>Dashboard: {percent}% complete</summary>
      <div className="cards">
        <div><strong>{stats.total}</strong>Tasks</div>
        <div><strong>{stats.done}</strong>Done</div>
        <div><strong>{stats.urgent}</strong>High priority open</div>
        <div><strong>{stats.overdue}</strong>Overdue</div>
      </div>
      <table>
        <thead>
          <tr><th>Person</th><th>Open</th><th>Done</th></tr>
        </thead>
        <tbody>
          {stats.workload.map((row, i) => (
            <tr key={i}><td>{row.name}</td><td>{row.open}</td><td>{row.done}</td></tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
