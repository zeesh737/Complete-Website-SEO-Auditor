"use client";
import SiteNavigation from "../SiteNavigation";

import { useCallback, useState } from "react";

const label = (value) => String(value ?? "—").replaceAll("_", " ");
const duration = (seconds) => {
  if (seconds == null) return "—";
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  return [days && `${days}d`, hours && `${hours}h`, minutes && `${minutes}m`, `${rest}s`].filter(Boolean).join(" ");
};
const Status = ({ value }) => <span className={`infraStatus ${["healthy", "ok", "online"].includes(value) ? "isGood" : ["degraded", "warning"].includes(value) ? "isWarn" : "isBad"}`}>{label(value || "unknown")}</span>;
const Metric = ({ name, value, detail }) => <article className="infraMetric"><span>{name}</span><strong>{value ?? "—"}</strong>{detail && <small>{detail}</small>}</article>;

export default function InfraHealthDashboard() {
  const [password, setPassword] = useState("");
  const [unlocked, setUnlocked] = useState(false);
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(async (secret = password) => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/infra-health", { headers: { "x-infra-health-password": secret }, cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not load infrastructure diagnostics.");
      setData(result);
      setUnlocked(true);
    } catch (err) {
      setError(err.message || "Could not load infrastructure diagnostics.");
      if (err.message?.includes("password")) setUnlocked(false);
    } finally {
      setBusy(false);
    }
  }, [password]);

  async function unlock(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/infra-health", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password }),
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not verify the password.");
      await refresh(password);
    } catch (err) {
      setError(err.message || "Could not verify the password.");
      setBusy(false);
    }
  }

  if (!unlocked) return <main className="infraPage"><SiteNavigation/><header className="infraHeader"><div><p className="eyebrow">PRIVATE SYSTEM DASHBOARD</p><h1>Infrastructure health</h1><p>Runtime, database, queue and worker status.</p></div><a href="/" className="infraBack">← Main site</a></header><section className="infraLock card"><div className="infraLockIcon" aria-hidden="true">⌑</div><p className="eyebrow">RESTRICTED ACCESS</p><h2>Enter your password</h2><p className="muted">This private page shows live operational details for your application.</p><form onSubmit={unlock}><label htmlFor="infra-password">Password</label><input id="infra-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter password" required/><button disabled={busy || !password}>{busy ? "Checking…" : "View infrastructure health"}</button></form>{error && <p role="alert" className="error">{error}</p>}</section></main>;

  const server = data?.server || {};
  const mongo = data?.mongodb || {};
  const queue = data?.queue?.queue || {};
  const worker = data?.application?.worker || {};
  const api = data?.application?.api || data?.api || {};

  return <main className="infraPage"><SiteNavigation/><header className="infraHeader"><div><p className="eyebrow">PRIVATE SYSTEM DASHBOARD</p><h1>Infrastructure health</h1><p>Live runtime, database, queue and worker diagnostics.</p></div><div className="infraHeaderActions"><a href="/" className="infraBack">← Main site</a><button onClick={() => refresh()} disabled={busy}>{busy ? "Refreshing…" : "Refresh system health"}</button></div></header>
    {error && <div className="infraError" role="alert">{error}</div>}
    <section className="infraStatusGrid">
      <article className="infraStatusCard"><div><span>API</span><Status value={api.status || "healthy"}/></div><small>Node {api.node || server.nodeVersion || "—"} · PID {api.pid ?? server.process?.pid ?? "—"}</small></article>
      <article className="infraStatusCard"><div><span>MongoDB</span><Status value={mongo.status}/></div><small>{mongo.database || "Database"} · {mongo.version || "version unavailable"}</small></article>
      <article className="infraStatusCard"><div><span>Audit queue</span><Status value={data?.queue?.status}/></div><small>{queue.queued ?? 0} queued · {queue.processing ?? 0} processing</small></article>
      <article className="infraStatusCard"><div><span>Worker</span><Status value={worker.status}/></div><small>{worker.workers?.filter((item) => item.status === "online").length ?? worker.activeWorkers ?? 0} active worker(s)</small></article>
    </section>

    <section className="card infraSection"><div className="infraSectionTitle"><div><p className="eyebrow">HOST PROCESS</p><h2>Server & runtime</h2></div><small>Sampled {data?.sampledAt ? new Date(data.sampledAt).toLocaleString() : "—"}</small></div><div className="infraMetricGrid"><Metric name="Host / OS" value={server.hostname || "—"} detail={[server.platform, server.release].filter(Boolean).join(" ")}/><Metric name="CPU" value={server.cpuCount ?? "—"} detail={server.cpuModel}/><Metric name="Memory used" value={server.memory?.usedPercent == null ? "—" : `${server.memory.usedPercent}%`} detail={server.memory ? `${server.memory.usedMB} MB / ${server.memory.totalMB} MB` : "—"}/><Metric name="Process uptime" value={duration(server.processUptimeSeconds)} detail={`System uptime ${duration(server.systemUptimeSeconds)}`}/></div><p className="infraRuntimeLine">Load average: {(server.loadAverage || []).join(" · ") || "—"} · Disk: {server.disk?.usedPercent == null ? "—" : `${server.disk.usedPercent}% used`} {server.disk?.freeMB != null && `(${server.disk.freeMB} MB free)`}</p></section>

    <section className="card infraSection"><div className="infraSectionTitle"><div><p className="eyebrow">PERSISTENCE</p><h2>MongoDB database</h2></div><Status value={mongo.status}/></div><p className="infraRuntimeLine">Host: {mongo.host || "—"} · Port: {mongo.port ?? "—"} · Database: {mongo.database || "—"}</p><div className="infraMetricGrid"><Metric name="Collections" value={mongo.totals?.collections}/><Metric name="Documents" value={mongo.totals?.documents}/><Metric name="Data size" value={mongo.totals?.dataMB == null ? "—" : `${mongo.totals.dataMB} MB`}/><Metric name="Index size" value={mongo.totals?.indexStorageMB == null ? "—" : `${mongo.totals.indexStorageMB} MB`}/></div>{mongo.collections?.length > 0 && <div className="tableWrap infraTable"><table><thead><tr><th>Collection</th><th>Documents</th><th>Storage</th><th>Indexes</th></tr></thead><tbody>{mongo.collections.map((item) => <tr key={item.name}><td>{item.name}</td><td>{item.documents ?? "—"}</td><td>{item.storageMB == null ? "—" : `${item.storageMB} MB`}</td><td>{item.indexes ?? "—"}</td></tr>)}</tbody></table></div>}</section>

    <section className="card infraSection"><div className="infraSectionTitle"><div><p className="eyebrow">BACKGROUND PROCESSING</p><h2>Queue & workers</h2></div><Status value={worker.status}/></div><div className="infraMetricGrid"><Metric name="Queued jobs" value={queue.queued ?? 0}/><Metric name="Active jobs" value={queue.processing ?? 0}/><Metric name="Completed jobs" value={queue.completed ?? 0}/><Metric name="Failed jobs" value={queue.failed ?? 0}/></div>{worker.workers?.length > 0 && <div className="tableWrap infraTable"><table><thead><tr><th>Worker</th><th>Status</th><th>Last heartbeat</th><th>Active job</th></tr></thead><tbody>{worker.workers.map((item, index) => <tr key={item.workerId || item.id || index}><td>{item.workerId || item.id || `Worker ${index + 1}`}</td><td><Status value={item.status}/></td><td>{item.lastSeenAt ? new Date(item.lastSeenAt).toLocaleString() : "—"}</td><td>{item.currentAuditId || "—"}</td></tr>)}</tbody></table></div>}</section>
    <footer className="infraFooter">Private diagnostics · noindex · Refreshed on demand</footer>
  </main>;
}
