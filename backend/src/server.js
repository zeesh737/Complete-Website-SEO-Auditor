import express from 'express';import cors from 'cors';import {z} from 'zod';import {connectDB} from './db.js';import {cfg} from './config.js';import { enqueueAudit, removeQueuedAuditJob } from './queue.js';
import {Audit,Page,Issue,AccessibilityAudit,PublicReport} from './models.js';import {validateURL} from './services/security.js';
import { auditPageAccessibility } from './services/accessibility.js';
import { pageSpeedPreview } from './services/external.js';
import { inspectWithSearchConsole, inspectWithBing } from './services/webmaster.js';
import { capturePagePreview } from './services/headlessAccessibility.js';
import { consumeAuditRateLimit } from './services/rateLimit.js';
import { ACCESSIBILITY_PROFILES, ACCESSIBILITY_TASKS, LENS_IDS } from './lib/lenses/contracts.js';
import { robots } from './services/discovery.js';
import { allDiagnostics } from './services/diagnostics.js';
import os from 'node:os';
import { timingSafeEqual } from 'node:crypto';
import { randomBytes } from 'node:crypto';
import { startAuditWorker } from './workers/auditWorkerRuntime.js';
const app=express();app.use(cors({origin:cfg.origin}));app.use(express.json({limit:'9mb'}));
app.get('/api/health',(req,res)=>res.set({ 'Cache-Control':'no-store', 'X-Robots-Tag':'noindex, nofollow' }).json({status:'ok'}));
app.get('/api/public-reports/:token', async (req, res) => {
 const token = String(req.params.token || '');
 if (!/^[A-Za-z0-9_-]{32}$/.test(token)) return res.status(404).set({ 'Cache-Control':'no-store', 'X-Robots-Tag':'noindex, nofollow, noarchive', 'Referrer-Policy':'no-referrer' }).json({ error: 'Shared report not found or expired.' });
 const shared = await PublicReport.findOne({ token, expiresAt: { $gt: new Date() } }).select('report').lean();
 if (!shared) return res.status(404).set({ 'Cache-Control':'no-store', 'X-Robots-Tag':'noindex, nofollow, noarchive', 'Referrer-Policy':'no-referrer' }).json({ error: 'Shared report not found or expired.' });
 return res.set({ 'Cache-Control':'no-store', 'X-Robots-Tag':'noindex, nofollow, noarchive', 'Referrer-Policy':'no-referrer' }).json({ report: shared.report });
});
app.get('/api/private-health/:token',async(req,res)=>{
 const expected=cfg.privateHealthToken||'';
 const supplied=String(req.params.token||'');
 const expectedBytes=Buffer.from(expected),suppliedBytes=Buffer.from(supplied);
 const valid=expectedBytes.length>0&&expectedBytes.length===suppliedBytes.length&&timingSafeEqual(expectedBytes,suppliedBytes);
 if(!valid)return res.status(404).set({ 'Cache-Control':'no-store', 'X-Robots-Tag':'noindex, nofollow, noarchive', 'Referrer-Policy':'no-referrer' }).json({error:'Not found'});
 try {
  const diagnostics=await allDiagnostics();
  const status=diagnostics.status==='healthy'?200:503;
  return res.status(status).set({ 'Cache-Control':'no-store', 'X-Robots-Tag':'noindex, nofollow, noarchive', 'Referrer-Policy':'no-referrer' }).json(diagnostics);
 } catch {
  return res.status(503).set({ 'Cache-Control':'no-store', 'X-Robots-Tag':'noindex, nofollow, noarchive', 'Referrer-Policy':'no-referrer' }).json({status:'degraded',error:'Private health diagnostics are temporarily unavailable'});
 }
});
app.use('/api',(req,res,next)=>req.path==='/health'||req.header('x-api-token')===cfg.token?next():res.status(401).json({error:'Unauthorized'}));
app.set('trust proxy', 1);
async function enforceAuditRateLimit(req, res) {
 const rate = await consumeAuditRateLimit(req.ip);
 if (rate.allowed) return true;
 res.set('Retry-After', String(Math.max(1, Math.ceil((rate.resetAt.getTime() - Date.now()) / 1000))));
 res.status(429).json({ error: `Audit limit reached (${rate.limit} per hour). Please try again after the hourly limit resets.` });
 return false;
}
const pageSpeedPreviewCache = new Map();
app.post('/api/pagespeed-preview', async (req, res) => {
 try {
  const url = String(req.body?.url || '');
  const strategy = req.body?.strategy === 'desktop' ? 'desktop' : 'mobile';
  const cacheKey = `${strategy}:${url}`;
  const cached = pageSpeedPreviewCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return res.json({ previewImage: cached.previewImage });
  const renderedPreview = await capturePagePreview(url, strategy);
  const result = renderedPreview ? { previewImage: renderedPreview } : await pageSpeedPreview(url, strategy);
  if (result.previewImage) pageSpeedPreviewCache.set(cacheKey, { previewImage: result.previewImage, expiresAt: Date.now() + 6 * 60 * 60 * 1000 });
  return res.set('Cache-Control', 'no-store').json(result);
 } catch (error) {
  return res.status(400).json({ error: error.response?.data?.error?.message || error.message || 'Could not create a page preview.' });
 }
});
app.post('/api/public-reports', async (req, res) => {
 const parsed = z.object({ report: z.record(z.unknown()) }).safeParse(req.body);
 if (!parsed.success || parsed.data.report.version !== 1 || !['ai', 'accessibility'].includes(parsed.data.report.type)) return res.status(400).json({ error: 'A valid completed audit report is required.' });
 const reportSize = Buffer.byteLength(JSON.stringify(parsed.data.report));
 if (reportSize > 8_000_000) return res.status(413).json({ error: 'This report exceeds the secure sharing size limit. Download the JSON report to retain every detail.' });
 const token = randomBytes(24).toString('base64url');
 const expiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
 const shared = await PublicReport.create({ token, report: parsed.data.report, expiresAt });
 res.status(201).set({ 'Cache-Control':'no-store', 'X-Robots-Tag':'noindex, nofollow, noarchive' }).json({ token: shared.token, expiresAt: shared.expiresAt });
});
const requestOwner = (req) => {
 const value = String(req.header('x-audit-owner') || '');
 return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value) ? value : null;
};
const requireOwner = (req, res) => {
 const ownerId = requestOwner(req);
 if (!ownerId) res.status(401).json({ error: 'A private browser identity is required. Reload the page and try again.' });
 return ownerId;
};
app.get('/api/admin/audit-history', async (_req, res) => {
 const [audits, accessibilityAudits] = await Promise.all([
  Audit.find().sort({ createdAt: -1 }).select('websiteUrl hostname status startedAt completedAt overallScore summary ownerId ownerName').lean(),
  AccessibilityAudit.find().sort({ createdAt: -1 }).select('requestedUrl finalUrl strategy status score passedChecks failedChecks testedChecks createdAt ownerId ownerName').lean()
 ]);
 res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow, noarchive' }).json({
  aiAudits: audits.map((audit) => ({ id: String(audit._id), websiteUrl: audit.websiteUrl, status: audit.status, startedAt: audit.startedAt, completedAt: audit.completedAt, overallScore: audit.overallScore, aiVisibilityScore: audit.summary?.aiVisibilityScore ?? null, ownerId: audit.ownerId || 'legacy', ownerName: audit.ownerName || null })),
  accessibilityAudits: accessibilityAudits.map((audit) => ({ id: String(audit._id), websiteUrl: audit.finalUrl || audit.requestedUrl, status: audit.status, createdAt: audit.createdAt, score: audit.score, failedChecks: audit.failedChecks, passedChecks: audit.passedChecks, testedChecks: audit.testedChecks, strategy: audit.strategy, ownerId: audit.ownerId || 'legacy', ownerName: audit.ownerName || null }))
 });
});
app.get('/api/admin/audit-history/:type/:id', async (req, res) => {
 const { type, id } = req.params;
 try {
  if (type === 'accessibility') {
   const audit = await AccessibilityAudit.findById(id).lean();
   if (!audit) return res.status(404).json({ error: 'Accessibility audit not found.' });
   const { _id, __v, result, ...savedRecord } = audit;
   return res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow, noarchive' }).json({ id: String(_id), type, savedRecord, ...result });
  }
  if (type !== 'ai') return res.status(400).json({ error: 'Choose an AI visibility or accessibility audit.' });
  const audit = await Audit.findById(id).lean();
  if (!audit) return res.status(404).json({ error: 'AI visibility audit not found.' });
  const [pages, issues] = await Promise.all([
   Page.find({ auditId: audit._id }).sort({ url: 1 }).lean(),
   Issue.find({ auditId: audit._id }).sort({ severity: 1, category: 1 }).lean()
  ]);
  const { _id, __v, ...savedRecord } = audit;
  return res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow, noarchive' }).json({ id: String(_id), type, savedRecord, websiteUrl: audit.websiteUrl, status: audit.status, startedAt: audit.startedAt, completedAt: audit.completedAt, overallScore: audit.overallScore, categoryScores: audit.categoryScores, summary: audit.summary, progress: audit.progress, error: audit.error, issues, pages });
 } catch {
  return res.status(400).json({ error: 'Could not load this audit report.' });
 }
});
app.delete('/api/admin/audit-history/:type/:id', async (req, res) => {
 const { type, id } = req.params;
 try {
  if (type === 'accessibility') {
   const result = await AccessibilityAudit.deleteOne({ _id: id });
   if (!result.deletedCount) return res.status(404).json({ error: 'Accessibility audit not found.' });
   return res.json({ deleted: true, type, id });
  }
  if (type !== 'ai') return res.status(400).json({ error: 'Choose an AI visibility or accessibility audit.' });
  const audit = await Audit.findById(id);
  if (!audit) return res.status(404).json({ error: 'AI visibility audit not found.' });
  if (audit.status === 'running') return res.status(409).json({ error: 'This audit is running. Wait for it to finish before deleting it.' });
  const queueRemoval = await removeQueuedAuditJob(audit._id);
  if (audit.status === 'queued' && queueRemoval.deletedCount === 0) {
   const { AuditJob } = await import('./models.js');
   const activeJob = await AuditJob.findOne({ auditId: audit._id, status: 'processing' }).lean();
   if (activeJob) return res.status(409).json({ error: 'This audit is being processed. Wait for it to finish before deleting it.' });
  }
  const { AuditJob } = await import('./models.js');
  await Promise.all([
   Page.deleteMany({ auditId: audit._id }),
   Issue.deleteMany({ auditId: audit._id }),
   AuditJob.deleteOne({ auditId: audit._id }),
   Audit.deleteOne({ _id: audit._id })
  ]);
  return res.json({ deleted: true, type, id });
 } catch {
  return res.status(400).json({ error: 'Could not delete this audit record.' });
 }
});
app.get('/api/accessibility/history', async (req, res) => {
 const ownerId = requireOwner(req, res); if (!ownerId) return;
 const limit = Math.min(200, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
 const rows = await AccessibilityAudit.find({ ownerId }).sort({ createdAt: -1 }).limit(limit).select('-result -__v -ownerId').lean();
 res.json(rows.map((row) => ({ ...row, id: String(row._id), _id: undefined })));
});
app.get('/api/accessibility/history/:id', async (req, res) => {
 const ownerId = requireOwner(req, res); if (!ownerId) return;
 try {
  const audit = await AccessibilityAudit.findOne({ _id: req.params.id, ownerId }).lean();
  if (!audit) return res.status(404).json({ error: 'Accessibility audit not found' });
  res.json({ id: String(audit._id), ...audit.result, createdAt: audit.createdAt });
 } catch {
  res.status(400).json({ error: 'Invalid accessibility audit ID' });
 }
});
app.post('/api/accessibility', async (req, res) => {
 const ownerId = requireOwner(req, res); if (!ownerId) return;
 if (!await enforceAuditRateLimit(req, res)) return;
 const parsed = z.object({ url: z.string().min(1).max(2048), strategy: z.enum(['mobile', 'desktop']).default('mobile'), includeHeadless: z.boolean().default(false), ownerName: z.string().trim().min(1).max(80).optional(), userNeeds: z.object({ profiles: z.array(z.enum(ACCESSIBILITY_PROFILES)).min(1).max(ACCESSIBILITY_PROFILES.length), task: z.enum(ACCESSIBILITY_TASKS) }).nullable().optional() }).safeParse(req.body);
 if (!parsed.success) return res.status(400).json({ error: 'Provide a valid public HTTP(S) page URL and a mobile or desktop strategy.' });
 let validated;
 try { validated = await validateURL(parsed.data.url); }
 catch (error) { return res.status(400).json({ error: error.message || 'Provide a valid public HTTP(S) page URL.' }); }
 try {
  const policy = await robots(validated.url);
  if (policy.parser?.isAllowed(validated.url, cfg.ua) === false) return res.status(403).json({ error: 'The site’s robots.txt does not allow this audit crawler to access the requested page.' });
  const result = await auditPageAccessibility(validated.url, parsed.data.strategy, { includeHeadless: parsed.data.includeHeadless, userNeeds: parsed.data.userNeeds || null });
  const saved = await AccessibilityAudit.create({
   ownerId,
   ownerName: parsed.data.ownerName,
   requestedUrl: result.requestedUrl || validated.url,
   finalUrl: result.finalUrl || validated.url,
   strategy: result.strategy || parsed.data.strategy,
   engine: result.engine || 'HTML document checks',
   status: result.status || 'limited',
   score: result.score ?? null,
   passedChecks: result.passedChecks,
   failedChecks: result.failedChecks,
   testedChecks: result.testedChecks,
   totalChecks: result.totalChecks,
   coveragePercent: result.coveragePercent,
   userNeedsSummary: result.userNeeds ? { profiles: result.userNeeds.profiles, task: result.userNeeds.task, score: result.userNeeds.score } : null,
   result
  });
  res.json({ ...result, auditId: String(saved._id), createdAt: saved.createdAt });
 } catch (error) {
  res.status(502).json({ error: error.message || 'The accessibility audit could not be completed.' });
 }
});
app.post('/api/audits',async(req,res)=>{
 const ownerId=requireOwner(req,res);if(!ownerId)return;
 if (!await enforceAuditRateLimit(req, res)) return;
 try {
  const body=z.object({websiteUrl:z.string().min(1).max(2048),ownerName:z.string().trim().min(1).max(80).optional(),lenses:z.array(z.enum(LENS_IDS)).min(1).default(['seo'])}).parse(req.body);
  const v=await validateURL(body.websiteUrl);
  const audit=await Audit.create({ownerId,ownerName:body.ownerName,websiteUrl:v.url,hostname:v.host,lenses:body.lenses,status:'queued'});
  try { await enqueueAudit({auditId:audit.id,websiteUrl:v.url,lenses:body.lenses,maxAttempts:2}); }
  catch(error) { audit.status='failed';audit.error='Queue submission failed: '+error.message;await audit.save();throw error; }
  res.status(202).json({auditId:audit.id,status:audit.status,websiteUrl:v.url,lenses:body.lenses});
 } catch(error) { res.status(400).json({error:error.message}); }
});
app.get('/api/audits',async(req,res)=>{const ownerId=requireOwner(req,res);if(!ownerId)return;const rows=await Audit.find({ownerId}).sort({createdAt:-1}).limit(Math.min(200,+req.query.limit||50)).lean();res.json(rows.map(a=>({id:a._id,websiteUrl:a.websiteUrl,status:a.status,progress:a.progress,startedAt:a.startedAt,completedAt:a.completedAt,overallScore:a.overallScore,aiVisibilityScore:a.summary?.aiVisibilityScore??null})))});
app.get('/api/audits/:id',async(req,res)=>{const ownerId=requireOwner(req,res);if(!ownerId)return;const a=await Audit.findOne({_id:req.params.id,ownerId}).lean();if(!a)return res.status(404).json({error:'Audit not found'});res.json({id:a._id,websiteUrl:a.websiteUrl,hostname:a.hostname,status:a.status,progress:a.progress,startedAt:a.startedAt,completedAt:a.completedAt,overallScore:a.overallScore,categoryScores:a.categoryScores,summary:a.summary,error:a.error,aiVisibilityScore:a.summary?.aiVisibilityScore??null})});
app.delete('/api/audits/:id',(_req,res)=>res.status(403).json({error:'Only the owner audit history page can delete records.'}));
app.get('/api/audits/:id/pages',async(req,res)=>{const ownerId=requireOwner(req,res);if(!ownerId)return;const audit=await Audit.exists({_id:req.params.id,ownerId});if(!audit)return res.status(404).json({error:'Audit not found'});res.json(await Page.find({auditId:req.params.id}).select('-__v -auditId').lean())});
app.get('/api/audits/:id/issues',async(req,res)=>{const ownerId=requireOwner(req,res);if(!ownerId)return;const audit=await Audit.exists({_id:req.params.id,ownerId});if(!audit)return res.status(404).json({error:'Audit not found'});const f={auditId:req.params.id};if(['critical','high','medium','low'].includes(req.query.severity))f.severity=req.query.severity;if(req.query.category)f.category=req.query.category;res.json(await Issue.find(f).select('-__v -auditId').lean())});
app.patch('/api/audits/:auditId/issues/:issueId',async(req,res)=>{
 const ownerId=requireOwner(req,res);if(!ownerId)return;
 const ownedAudit=await Audit.exists({_id:req.params.auditId,ownerId});if(!ownedAudit)return res.status(404).json({error:'Audit not found'});
 const parsed=z.object({status:z.enum(['open','fixed','ignored'])}).safeParse(req.body);
 if(!parsed.success)return res.status(400).json({error:'Status must be open, fixed or ignored'});
 try{const issue=await Issue.findOneAndUpdate({_id:req.params.issueId,auditId:req.params.auditId},{$set:{status:parsed.data.status}},{new:true,runValidators:true}).select('-__v -auditId').lean();if(!issue)return res.status(404).json({error:'Issue not found'});res.json(issue)}catch(e){res.status(400).json({error:'Invalid audit or issue ID'})}
});
app.post('/api/audits/:id/integrations/search-console', async (req, res) => {
 const ownerId = requireOwner(req, res); if (!ownerId) return;
 const parsed = z.object({ siteUrl: z.string().min(1).max(2048), accessToken: z.string().min(20).max(8192) }).safeParse(req.body);
 if (!parsed.success) return res.status(400).json({ error: 'Connect Google Search Console and provide the matching verified property.' });
 try {
  const audit = await Audit.findOne({ _id: req.params.id, ownerId }).select('websiteUrl').lean();
  if (!audit) return res.status(404).json({ error: 'Audit not found' });
  const result = await inspectWithSearchConsole({ url: audit.websiteUrl, ...parsed.data });
  return res.set('Cache-Control', 'no-store').json(result);
 } catch (error) {
  const status = error.response?.status === 401 || error.response?.status === 403 ? 403 : error.response ? 502 : 400;
  return res.status(status).json({ error: error.response?.data?.error?.message || error.message || 'Google Search Console inspection failed.' });
 }
});
app.post('/api/audits/:id/integrations/bing-webmaster', async (req, res) => {
 const ownerId = requireOwner(req, res); if (!ownerId) return;
 const parsed = z.object({ siteUrl: z.string().min(1).max(2048), apiKey: z.string().min(20).max(512) }).safeParse(req.body);
 if (!parsed.success) return res.status(400).json({ error: 'Provide the verified Bing Webmaster site and API key.' });
 try {
  const audit = await Audit.findOne({ _id: req.params.id, ownerId }).select('websiteUrl').lean();
  if (!audit) return res.status(404).json({ error: 'Audit not found' });
  const result = await inspectWithBing({ url: audit.websiteUrl, ...parsed.data });
  return res.set('Cache-Control', 'no-store').json(result);
 } catch (error) {
  const status = error.response ? (error.response.status < 500 ? 400 : 502) : 400;
  return res.status(status).json({ error: error.response?.data?.Message || error.response?.data?.message || error.message || 'Bing Webmaster inspection failed.' });
 }
});
await connectDB();
let embeddedWorker = null;
if (process.env.ENABLE_EMBEDDED_WORKER === 'true') {
 embeddedWorker = await startAuditWorker({ workerId: `embedded-${os.hostname()}-${process.pid}`, connect: false });
}
const server = app.listen(cfg.port,()=>console.log('API listening on '+cfg.port));
if (embeddedWorker) {
 process.once('SIGTERM',async()=>{await embeddedWorker.stop('SIGTERM');server.close(()=>process.exit(0));});
 process.once('SIGINT',async()=>{await embeddedWorker.stop('SIGINT');server.close(()=>process.exit(0));});
}
