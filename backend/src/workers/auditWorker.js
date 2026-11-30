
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
  finalizeExhaustedExpiredJobs
} from '../queue.js';

const workerId = process.env.WORKER_ID || `${os.hostname()}-${process.pid}`;
const POLL_INTERVAL_MS = Math.max(250, Number(process.env.WORKER_POLL_INTERVAL_MS || 1500));
let stopping = false;
let currentJob = null;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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
    await runAudit(String(job.auditId), job.websiteUrl);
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

async function main() {
  await connectDB();
  const recovered = await recoverQueuedAudits();
  await heartbeat(workerId, 'online', null);
  console.log(`[worker] recovered ${recovered} legacy queued audit(s)`);
  console.log(`[worker] MongoDB-backed audit worker ready (${workerId})`);

  while (!stopping) {
    try {
      await heartbeat(workerId, 'online', currentJob?.auditId || null);
      await finalizeExhaustedExpiredJobs();
      const job = await claimAuditJob(workerId);
      if (job) {
        await processJob(job);
      } else {
        await wait(POLL_INTERVAL_MS);
      }
    } catch (error) {
      console.error('[worker] polling error:', error.stack || error.message);
      await heartbeat(workerId, 'degraded', currentJob?.auditId || null, error.message).catch(() => {});
      await wait(Math.max(POLL_INTERVAL_MS, 3000));
    }
  }

  await heartbeat(workerId, 'offline', currentJob?.auditId || null).catch(() => {});
  process.exit(0);
}

async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  console.log(`[worker] received ${signal}; shutting down`);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

main().catch(async (error) => {
  console.error('[worker] fatal startup error:', error.stack || error.message);
  await heartbeat(workerId, 'offline', null, error.message).catch(() => {});
  process.exit(1);
});
