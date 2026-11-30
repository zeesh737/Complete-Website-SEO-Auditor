import os from 'node:os';
import fs from 'node:fs/promises';
import process from 'node:process';
import mongoose from 'mongoose';
import { queueDiagnostics as getQueueDiagnostics, workerDiagnostics } from '../queue.js';

const bytes = (n) => Math.round(n / 1024 / 1024 * 10) / 10;
const startedAt = new Date();
const requestSamples = [];
export function recordRequest(req, res, next) {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
    requestSamples.push({ method: req.method, path: req.path, statusCode: res.statusCode, durationMs: Math.round(durationMs * 100) / 100, responseHeaders: { 'content-type': res.getHeader('content-type') || null, 'cache-control': res.getHeader('cache-control') || null }, at: new Date() });
    if (requestSamples.length > 200) requestSamples.shift();
  });
  next();
}
export function apiRequestDiagnostics() {
  const samples = requestSamples.slice(-100);
  const durations = samples.map(x => x.durationMs).sort((a,b) => a-b);
  const percentile = p => durations.length ? durations[Math.min(durations.length-1, Math.ceil(durations.length*p)-1)] : null;
  return { sampledRequests: samples.length, averageLatencyMs: durations.length ? Math.round(durations.reduce((a,b)=>a+b,0)/durations.length*100)/100 : null, p95LatencyMs: percentile(.95), statusCounts: samples.reduce((a,x)=>(a[x.statusCode]=(a[x.statusCode]||0)+1,a),{}), recent: samples.slice(-30).reverse() };
}

export function apiInformation() {
  return {
    name: 'Website SEO & AI Visibility Audit API',
    version: process.env.npm_package_version || '1.0.0',
    environment: process.env.NODE_ENV || 'development',
    node: process.version,
    pid: process.pid,
    startedAt,
    uptimeSeconds: Math.floor(process.uptime()),
    endpoints: [
      { method: 'GET', path: '/api/health', description: 'Liveness and dependency health' },
      { method: 'GET', path: '/api/diagnostics', description: 'API, server, MongoDB, MongoDB-backed queue and worker diagnostics' },
      { method: 'GET', path: '/api/diagnostics/server', description: 'Server and process metrics' },
      { method: 'GET', path: '/api/diagnostics/mongodb', description: 'MongoDB connection and database statistics' },
      { method: 'GET', path: '/api/diagnostics/queue', description: 'MongoDB-backed audit queue statistics' },
      { method: 'GET', path: '/api/diagnostics/application', description: 'Application process and worker status' },
      { method: 'GET', path: '/api/diagnostics/api', description: 'API metadata and endpoint catalogue' },
      { method: 'GET', path: '/api/audits', description: 'Audit history' },
      { method: 'POST', path: '/api/audits', description: 'Queue a website audit' },
      { method: 'POST', path: '/api/accessibility', description: 'Audit one public page for accessibility and return affected elements and code suggestions' }
    ]
  };
}

export async function serverDiagnostics() {
  let disk = null;
  try {
    const s = await fs.statfs(process.cwd());
    const total = s.blocks * s.bsize;
    const free = s.bavail * s.bsize;
    disk = { totalMB: bytes(total), freeMB: bytes(free), usedPercent: total ? Math.round((total - free) / total * 1000) / 10 : null, path: process.cwd() };
  } catch (error) { disk = { status: 'not_available', reason: error.message }; }
  const cpus = os.cpus();
  const memoryTotal = os.totalmem();
  const memoryFree = os.freemem();
  return {
    hostname: os.hostname(), platform: os.platform(), release: os.release(), architecture: os.arch(),
    nodeVersion: process.version, cpuCount: cpus.length, cpuModel: cpus[0]?.model || null,
    loadAverage: os.loadavg(), memory: { totalMB: bytes(memoryTotal), freeMB: bytes(memoryFree), usedMB: bytes(memoryTotal - memoryFree), usedPercent: Math.round((memoryTotal - memoryFree) / memoryTotal * 1000) / 10 },
    disk, systemUptimeSeconds: Math.floor(os.uptime()), processUptimeSeconds: Math.floor(process.uptime()),
    process: { pid: process.pid, memoryMB: Object.fromEntries(Object.entries(process.memoryUsage()).map(([k,v]) => [k, bytes(v)])), cpuUsageMicros: process.cpuUsage() },
    sampledAt: new Date()
  };
}

export async function mongoDiagnostics() {
  const connection = mongoose.connection;
  if (connection.readyState !== 1) return { status: 'down', readyState: connection.readyState, host: connection.host || null, database: connection.name || null };
  try {
    const db = connection.db;
    const [ping, stats, collections] = await Promise.all([
      db.admin().command({ ping: 1 }),
      db.stats(),
      db.listCollections({}, { nameOnly: true }).toArray()
    ]);
    const collectionStats = await Promise.all(collections.map(async ({ name }) => {
      try { const s = await db.command({ collStats: name }); return { name, documents: s.count ?? null, storageMB: bytes(s.storageSize || 0), indexes: s.nindexes ?? null, indexStorageMB: bytes(s.totalIndexSize || 0) }; }
      catch { return { name, documents: null, storageMB: null, indexes: null, note: 'Collection stats unavailable for current DB role' }; }
    }));
    let server = null;
    try { const s = await db.admin().command({ serverStatus: 1 }); server = { version: s.version, connections: s.connections ? { current: s.connections.current, available: s.connections.available } : null, opcounters: s.opcounters || null }; } catch { /* serverStatus may require elevated privileges */ }
    return { status: ping.ok === 1 ? 'healthy' : 'degraded', readyState: connection.readyState, host: connection.host, port: connection.port, database: connection.name, version: server?.version || null, collections: collectionStats, totals: { collections: collections.length, documents: stats.objects ?? null, dataMB: bytes(stats.dataSize || 0), storageMB: bytes(stats.storageSize || 0), indexes: stats.indexes ?? null, indexStorageMB: bytes(stats.indexSize || 0) }, server, sampledAt: new Date() };
  } catch (error) { return { status: 'degraded', error: error.message, host: connection.host || null, database: connection.name || null }; }
}

export async function queueDiagnostics() {
  try {
    const queue = await getQueueDiagnostics();
    return { status: 'healthy', queue, sampledAt: new Date() };
  } catch (error) {
    return { status: 'down', error: error.message, sampledAt: new Date() };
  }
}

export async function applicationDiagnostics() {
  const worker = await workerDiagnostics().catch((error) => ({
    status: 'unknown_or_offline',
    workers: [],
    error: error.message
  }));
  return {
    api: { status: 'healthy', pid: process.pid, uptimeSeconds: Math.floor(process.uptime()) },
    worker,
    dependencies: { mongodb: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected' },
    nodeEnvironment: process.env.NODE_ENV || 'development',
    sampledAt: new Date()
  };
}

export async function allDiagnostics() {
  const [server, mongodb, queue, application] = await Promise.all([
    serverDiagnostics(),
    mongoDiagnostics(),
    queueDiagnostics(),
    applicationDiagnostics()
  ]);
  const statuses = [mongodb.status, queue.status, application.worker.status];
  return {
    status: statuses.some((status) => !['healthy', 'ok'].includes(status)) ? 'degraded' : 'healthy',
    api: { ...apiInformation(), requestMetrics: apiRequestDiagnostics() },
    server,
    mongodb,
    queue,
    application,
    sampledAt: new Date()
  };
}
