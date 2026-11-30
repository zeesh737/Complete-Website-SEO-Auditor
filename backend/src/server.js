import express from 'express';
import cors from 'cors';
import { z } from 'zod';
import mongoose from 'mongoose';
import os from 'node:os';
import { connectDB } from './db.js';
import { cfg } from './config.js';
import { enqueueAudit, removeQueuedAuditJob } from './queue.js';
import { Audit, Page, Issue } from './models.js';
import { validateURL } from './services/security.js';
import { auditPageAccessibility } from './services/accessibility.js';
import { apiInformation, serverDiagnostics, mongoDiagnostics, queueDiagnostics, applicationDiagnostics, allDiagnostics, recordRequest, apiRequestDiagnostics } from './services/diagnostics.js';
import { startAuditWorker } from './workers/auditWorkerRuntime.js';

const app = express();
app.use(recordRequest);
app.use(cors({ origin: cfg.origin }));
app.use(express.json({ limit: '32kb' }));

app.get('/api/health', async (req, res) => {
  const connected = await mongoose.connection.db?.admin().command({ ping: 1 }).then((x) => x?.ok === 1).catch(() => false);
  const status = connected ? 'ok' : 'degraded';
  res.status(connected ? 200 : 503).json({ status, database: connected ? 'healthy' : 'down', timestamp: new Date() });
});
app.use('/api', (req, res, next) => req.path === '/health' || req.header('x-api-token') === cfg.token ? next() : res.status(401).json({ error: 'Unauthorized' }));
app.get('/api/diagnostics', async (req, res) => res.json(await allDiagnostics()));
app.get('/api/diagnostics/api', (req, res) => res.json({ ...apiInformation(), requestMetrics: apiRequestDiagnostics() }));
app.get('/api/diagnostics/server', async (req, res) => res.json(await serverDiagnostics()));
app.get('/api/diagnostics/mongodb', async (req, res) => { const data = await mongoDiagnostics(); res.status(data.status === 'down' ? 503 : 200).json(data); });
app.get('/api/diagnostics/queue', async (req, res) => res.json(await queueDiagnostics()));
app.get('/api/diagnostics/application', async (req, res) => res.json(await applicationDiagnostics()));

app.post('/api/accessibility', async (req, res) => {
  const parsed = z.object({
    url: z.string().min(1).max(2048),
    strategy: z.enum(['mobile', 'desktop']).default('mobile'),
  }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Provide a valid public HTTP(S) page URL and a mobile or desktop strategy.' });
  let validated;
  try {
    validated = await validateURL(parsed.data.url);
  } catch (error) {
    return res.status(400).json({ error: error.message || 'Provide a valid public HTTP(S) page URL.' });
  }
  try {
    const result = await auditPageAccessibility(validated.url, parsed.data.strategy);
    res.json(result);
  } catch (error) {
    res.status(502).json({ error: error.message || 'The accessibility audit could not be completed.' });
  }
});

app.post('/api/audits', async (req, res) => {
  try {
    const body = z.object({ websiteUrl: z.string().min(1).max(2048) }).parse(req.body);
    const validated = await validateURL(body.websiteUrl);
    const audit = await Audit.create({ websiteUrl: validated.url, hostname: validated.host, status: 'queued' });
    try { await enqueueAudit({ auditId: audit.id, websiteUrl: validated.url, maxAttempts: 2 }); }
    catch (error) { audit.status = 'failed'; audit.error = 'Queue submission failed: ' + error.message; await audit.save(); throw error; }
    res.status(202).json({ auditId: audit.id, status: audit.status, websiteUrl: validated.url });
  } catch (error) { res.status(400).json({ error: error.message }); }
});

app.get('/api/audits', async (req, res) => {
  const rows = await Audit.find().sort({ createdAt: -1 }).limit(Math.min(200, +req.query.limit || 50)).lean();
  res.json(rows.map((audit) => ({ id: audit._id, websiteUrl: audit.websiteUrl, status: audit.status, progress: audit.progress, startedAt: audit.startedAt, completedAt: audit.completedAt, overallScore: audit.overallScore, aiVisibilityScore: audit.summary?.aiVisibilityScore ?? null })));
});
app.get('/api/audits/:id', async (req, res) => {
  const audit = await Audit.findById(req.params.id).lean();
  if (!audit) return res.status(404).json({ error: 'Audit not found' });
  res.json({ id: audit._id, websiteUrl: audit.websiteUrl, hostname: audit.hostname, status: audit.status, progress: audit.progress, startedAt: audit.startedAt, completedAt: audit.completedAt, overallScore: audit.overallScore, categoryScores: audit.categoryScores, summary: audit.summary, error: audit.error, aiVisibilityScore: audit.summary?.aiVisibilityScore ?? null });
});
app.delete('/api/audits/:id', async (req, res) => {
  try {
    const audit = await Audit.findById(req.params.id);
    if (!audit) return res.status(404).json({ error: 'Audit not found' });
    if (audit.status === 'running') return res.status(409).json({ error: 'This audit is currently running. Wait for it to finish before deleting it.' });
    const queueRemoval = await removeQueuedAuditJob(audit._id);
    if (audit.status === 'queued' && queueRemoval.deletedCount === 0) {
      const { AuditJob } = await import('./models.js');
      const activeJob = await AuditJob.findOne({ auditId: audit._id, status: 'processing' }).lean();
      if (activeJob) return res.status(409).json({ error: 'This audit is already being processed. Wait for it to finish before deleting it.' });
    }
    await Promise.all([Page.deleteMany({ auditId: audit._id }), Issue.deleteMany({ auditId: audit._id })]);
    await Audit.deleteOne({ _id: audit._id });
    res.json({ success: true, deletedAuditId: String(audit._id) });
  } catch (error) { res.status(500).json({ error: 'Failed to delete audit: ' + error.message }); }
});
app.get('/api/audits/:id/pages', async (req, res) => res.json(await Page.find({ auditId: req.params.id }).select('-__v -auditId').lean()));
app.get('/api/audits/:id/issues', async (req, res) => { const filter = { auditId: req.params.id }; if (['critical', 'high', 'medium', 'low'].includes(req.query.severity)) filter.severity = req.query.severity; if (req.query.category) filter.category = req.query.category; res.json(await Issue.find(filter).select('-__v -auditId').lean()); });
app.patch('/api/audits/:auditId/issues/:issueId', async (req, res) => {
  const parsed = z.object({ status: z.enum(['open', 'fixed', 'ignored']) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Status must be open, fixed or ignored' });
  try {
    const issue = await Issue.findOneAndUpdate({ _id: req.params.issueId, auditId: req.params.auditId }, { $set: { status: parsed.data.status } }, { new: true, runValidators: true }).select('-__v -auditId').lean();
    if (!issue) return res.status(404).json({ error: 'Issue not found' });
    res.json(issue);
  } catch { res.status(400).json({ error: 'Invalid audit or issue ID' }); }
});

await connectDB();
let embeddedWorker = null;
if (process.env.ENABLE_EMBEDDED_WORKER === 'true') {
  embeddedWorker = await startAuditWorker({ workerId: `embedded-${os.hostname()}-${process.pid}`, connect: false });
}
const server = app.listen(cfg.port, () => console.log('API listening on ' + cfg.port));
if (embeddedWorker) {
  process.once('SIGTERM', async () => { await embeddedWorker.stop('SIGTERM'); server.close(() => process.exit(0)); });
  process.once('SIGINT', async () => { await embeddedWorker.stop('SIGINT'); server.close(() => process.exit(0)); });
}
