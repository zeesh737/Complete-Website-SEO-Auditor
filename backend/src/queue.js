
import os from 'node:os';
import { Audit, AuditJob, Page, Issue, WorkerHeartbeat } from './models.js';

const LEASE_MS = Math.max(60000, Number(process.env.AUDIT_JOB_LEASE_MS || 15 * 60 * 1000));

// Recover legacy audits that were marked queued before switching away from BullMQ/Redis.
export async function recoverQueuedAudits() {
  const cursor = Audit.find({ status: 'queued' }).select('_id websiteUrl').lean().cursor();
  let recovered = 0;
  for await (const audit of cursor) {
    const result = await AuditJob.updateOne(
      { auditId: audit._id },
      { $setOnInsert: { auditId: audit._id, websiteUrl: audit.websiteUrl, status: 'queued', attemptsMade: 0, maxAttempts: 2, availableAt: new Date() } },
      { upsert: true }
    );
    if (result.upsertedCount) recovered += 1;
  }
  return recovered;
}

export async function enqueueAudit({ auditId, websiteUrl, lenses = ['seo'], maxAttempts = 2 }) {
  return AuditJob.create({
    auditId,
    websiteUrl,
    lenses,
    maxAttempts,
    status: 'queued',
    availableAt: new Date()
  });
}

// Atomic claim prevents two worker processes from taking the same job.
export async function claimAuditJob(workerId) {
  const now = new Date();
  return AuditJob.findOneAndUpdate(
    {
      $expr: { $lt: ['$attemptsMade', '$maxAttempts'] },
      $or: [
        { status: 'queued', availableAt: { $lte: now } },
        { status: 'processing', lockedUntil: { $lte: now } }
      ]
    },
    {
      $set: {
        status: 'processing',
        workerId,
        lockedUntil: new Date(now.getTime() + LEASE_MS),
        startedAt: now
      },
      $inc: { attemptsMade: 1 }
    },
    { sort: { availableAt: 1, createdAt: 1 }, new: true }
  ).lean();
}

export async function renewAuditLease(jobId, workerId) {
  return AuditJob.updateOne(
    { _id: jobId, workerId, status: 'processing' },
    { $set: { lockedUntil: new Date(Date.now() + LEASE_MS) } }
  );
}

export async function completeAuditJob(jobId, workerId) {
  return AuditJob.updateOne(
    { _id: jobId, workerId },
    { $set: { status: 'completed', completedAt: new Date(), lockedUntil: null, lastError: null } }
  );
}

export async function failAuditJob(job, workerId, error) {
  const message = String(error?.message || error || 'Unknown worker error').slice(0, 4000);
  const exhausted = job.attemptsMade >= job.maxAttempts;
  const now = new Date();
  const retryDelayMs = exhausted ? 0 : Math.min(60000, 3000 * (2 ** Math.max(0, job.attemptsMade - 1)));
  const result = await AuditJob.updateOne(
    { _id: job._id, workerId, status: 'processing' },
    {
      $set: {
        status: exhausted ? 'failed' : 'queued',
        availableAt: new Date(now.getTime() + retryDelayMs),
        lockedUntil: null,
        workerId: null,
        lastError: message,
        ...(exhausted ? { completedAt: now } : {})
      }
    }
  );

  if (result.modifiedCount) {
    await Audit.updateOne(
      { _id: job.auditId },
      {
        $set: exhausted
          ? {
              status: 'failed',
              error: message,
              completedAt: now,
              progress: { stage: 'failed', percent: 100, message, updatedAt: now }
            }
          : {
              status: 'queued',
              error: message,
              progress: {
                stage: 'queued',
                percent: 0,
                message: `Audit failed; retry scheduled (${job.attemptsMade}/${job.maxAttempts})`,
                updatedAt: now
              }
            }
      }
    );
  }
  return result;
}

export async function removeQueuedAuditJob(auditId) {
  return AuditJob.deleteOne({ auditId, status: 'queued' });
}


export async function finalizeExhaustedExpiredJobs() {
  const now = new Date();
  const reason = 'Worker lease expired after the final attempt.';
  const expiredJobs = await AuditJob.find(
    { status: 'processing', lockedUntil: { $lte: now }, $expr: { $gte: ['$attemptsMade', '$maxAttempts'] } },
    { _id: 1, auditId: 1 }
  ).lean();

  if (!expiredJobs.length) return { modifiedCount: 0 };

  const ids = expiredJobs.map((job) => job._id);
  const result = await AuditJob.updateMany(
    { _id: { $in: ids }, status: 'processing', lockedUntil: { $lte: now } },
    { $set: { status: 'failed', completedAt: now, lockedUntil: null, workerId: null, lastError: reason } }
  );
  await Audit.updateMany(
    { _id: { $in: expiredJobs.map((job) => job.auditId) }, status: { $in: ['queued', 'running'] } },
    { $set: {
      status: 'failed',
      error: reason,
      completedAt: now,
      progress: { stage: 'failed', percent: 100, message: reason, updatedAt: now }
    } }
  );
  return result;
}

export async function queueDiagnostics() {
  const [queued, processing, completed, failed, expired] = await Promise.all([
    AuditJob.countDocuments({ status: 'queued' }),
    AuditJob.countDocuments({ status: 'processing', lockedUntil: { $gt: new Date() } }),
    AuditJob.countDocuments({ status: 'completed' }),
    AuditJob.countDocuments({ status: 'failed' }),
    AuditJob.countDocuments({ status: 'processing', lockedUntil: { $lte: new Date() } })
  ]);
  return { name: 'mongodb-audit-jobs', queued, processing, completed, failed, expired };
}

export async function heartbeat(workerId, status = 'online', currentAuditId = null, lastError = null) {
  return WorkerHeartbeat.findOneAndUpdate(
    { workerId },
    {
      $set: {
        hostname: os.hostname(),
        pid: process.pid,
        status,
        currentAuditId,
        lastSeenAt: new Date(),
        lastError
      }
    },
    { upsert: true, new: true }
  );
}

export async function workerDiagnostics() {
  const cutoff = new Date(Date.now() - 90_000);
  const workers = await WorkerHeartbeat.find({ lastSeenAt: { $gte: cutoff } }).sort({ lastSeenAt: -1 }).lean();
  const formatted = workers.map(({ workerId, hostname, pid, status, lastSeenAt, currentAuditId, lastError }) => ({
    workerId, hostname, pid, status, lastSeenAt, currentAuditId, lastError,
    heartbeatAgeSeconds: Math.max(0, Math.floor((Date.now() - new Date(lastSeenAt).getTime()) / 1000))
  }));
  return {
    status: formatted.some((worker) => worker.status === 'online') ? 'healthy' : 'unknown_or_offline',
    heartbeatAgeSeconds: formatted[0]?.heartbeatAgeSeconds ?? null,
    workers: formatted
  };
}

// Comparison audits need temporary queue storage while running and while the
// report is open. Remove their dependent records after the retrieval window.
// Standard audits and active jobs are never included.
export async function pruneComparisonAudits(now = new Date()) {
  const cutoff = new Date(now.getTime() - 2 * 60 * 60 * 1000);
  const rows = await Audit.find({
    purpose: 'comparison',
    status: { $in: ['completed', 'failed'] },
    completedAt: { $lte: cutoff }
  }).select('_id').limit(100).lean();
  for (const { _id } of rows) {
    // A worker may still be finishing its job after the audit was marked done.
    if (await AuditJob.exists({ auditId: _id, status: { $in: ['queued', 'processing'] } })) continue;
    await Promise.all([
      Page.deleteMany({ auditId: _id }),
      Issue.deleteMany({ auditId: _id }),
      AuditJob.deleteOne({ auditId: _id, status: { $ne: 'processing' } })
    ]);
    await Audit.deleteOne({ _id, purpose: 'comparison', status: { $in: ['completed', 'failed'] } });
  }
}
