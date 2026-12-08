import { createHash } from 'node:crypto';
import { AuditRateLimit } from '../models.js';
import { cfg } from '../config.js';

const HOUR_MS = 60 * 60 * 1000;

export async function consumeAuditRateLimit(ipAddress) {
  const now = Date.now();
  const bucket = Math.floor(now / HOUR_MS);
  const expiresAt = new Date((bucket + 1) * HOUR_MS);
  const ipHash = createHash('sha256').update(String(ipAddress || 'unknown')).digest('hex');
  const key = `${bucket}:${ipHash}`;
  let row;
  try {
    row = await AuditRateLimit.findOneAndUpdate(
      { key },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    ).lean();
  } catch (error) {
    if (error?.code !== 11000) throw error;
    row = await AuditRateLimit.findOneAndUpdate({ key }, { $inc: { count: 1 } }, { new: true }).lean();
  }
  const limit = cfg.auditRateLimitPerHour;
  return { allowed: (row?.count || 0) <= limit, limit, resetAt: expiresAt, remaining: Math.max(0, limit - (row?.count || 0)) };
}
