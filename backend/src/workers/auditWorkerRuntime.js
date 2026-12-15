import os from 'node:os';
import { connectDB } from '../db.js';
import { runAudit } from '../services/audit.js';
import {
  claimAuditJob,
  recoverQueuedAudits,
  completeAuditJob,
  failAuditJob,
  heartbeat,
  renewAuditLease,
  finalizeExhaustedExpiredJobs,
  pruneComparisonAudits
} from '../queue.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function startAuditWorker({
  workerId = process.env.WORKER_ID || `${os.hostname()}-${process.pid}`,
  pollIntervalMs = Math.max(250, Number(process.env.WORKER_POLL_INTERVAL_MS || 1500)),
  connect = true
} = {}) {
  if (connect) await connectDB();

  const recovered = await recoverQueuedAudits();
  await heartbeat(workerId, 'online', null);
  console.log(`[worker] recovered ${recovered} legacy queued audit(s)`);
  console.log(`[worker] MongoDB-backed audit worker ready (${workerId})`);

  let stopping = false;
  let currentJob = null;

  async function processJob(job) {
    currentJob = job;
    const leaseTimer = setInterval(() => {
      renewAuditLease(job._id, workerId).catch((error) =>
        console.error('[worker] lease renewal failed:', error.message)
      );
      heartbeat(workerId, 'online', job.auditId).catch((error) =>
        console.error('[worker] heartbeat failed:', error.message)
      );
    }, 30_000);

    try {
      console.log(`[worker] claimed audit ${job.auditId}; attempt ${job.attemptsMade}/${job.maxAttempts}`);
      await runAudit(String(job.auditId), job.websiteUrl, { lenses: job.lenses || ['seo'] });
      await completeAuditJob(job._id, workerId);
      console.log(`[worker] completed audit ${job.auditId}`);
    } catch (error) {
      console.error(`[worker] audit ${job.auditId} failed:`, error.stack || error.message);
      await failAuditJob(job, workerId, error);
    } finally {
      clearInterval(leaseTimer);
      currentJob = null;
      await heartbeat(workerId, 'online', null).catch(() => {});
    }
  }

  let nextComparisonPrune = 0;
  const done = (async () => {
    while (!stopping) {
      try {
        await heartbeat(workerId, 'online', currentJob?.auditId || null);
        await finalizeExhaustedExpiredJobs();
        if (Date.now() >= nextComparisonPrune) {
          await pruneComparisonAudits().catch(error => console.error("[worker] comparison cleanup failed:", error.message));
          nextComparisonPrune = Date.now() + 5 * 60 * 1000;
        }
        const job = await claimAuditJob(workerId);
        if (job) await processJob(job);
        else await wait(pollIntervalMs);
      } catch (error) {
        console.error('[worker] polling error:', error.stack || error.message);
        await heartbeat(workerId, 'degraded', currentJob?.auditId || null, error.message).catch(() => {});
        await wait(Math.max(pollIntervalMs, 3000));
      }
    }
    await heartbeat(workerId, 'offline', currentJob?.auditId || null).catch(() => {});
  })();

  return {
    done,
    async stop(signal = 'shutdown') {
      if (stopping) return done;
      stopping = true;
      console.log(`[worker] received ${signal}; shutting down`);
      return done;
    }
  };
}
