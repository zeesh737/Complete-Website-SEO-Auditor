import mongoose from 'mongoose';
import { cfg } from '../src/config.js';
import { Audit, AuditJob, AccessibilityCache, AuditRateLimit } from '../src/models.js';

// Additive migration only: existing audit records and reports are preserved.
await mongoose.connect(cfg.mongo);
try {
  const [audits, jobs] = await Promise.all([
    Audit.updateMany({ $or: [{ lenses: { $exists: false } }, { lenses: { $size: 0 } }] }, { $set: { lenses: ['seo'] } }),
    AuditJob.updateMany({ $or: [{ lenses: { $exists: false } }, { lenses: { $size: 0 } }] }, { $set: { lenses: ['seo'] } }),
    AccessibilityCache.collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    AuditRateLimit.collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  ]);
  console.log(`Lens migration complete. Audits updated: ${audits.modifiedCount}; queued jobs updated: ${jobs.modifiedCount}. No existing documents were deleted.`);
} finally {
  await mongoose.disconnect();
}
