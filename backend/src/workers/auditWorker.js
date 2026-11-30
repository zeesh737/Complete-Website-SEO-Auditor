import { startAuditWorker } from './auditWorkerRuntime.js';

const worker = await startAuditWorker();
const shutdown = async (signal) => {
  await worker.stop(signal);
  process.exit(0);
};

process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));
await worker.done;
