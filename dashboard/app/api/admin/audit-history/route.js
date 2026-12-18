import { timingSafeEqual } from "node:crypto";

export const dynamic = "force-dynamic";
const headers = { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow, noarchive" };

function matchesPassword(supplied, expected) {
  const left = Buffer.from(String(supplied || ""));
  const right = Buffer.from(String(expected || ""));
  return left.length > 0 && left.length === right.length && timingSafeEqual(left, right);
}

export async function GET(request) {
  if (!matchesPassword(request.headers.get("x-audit-admin-password"), process.env.AUDIT_HISTORY_ADMIN_PASSWORD || "audithistory")) {
    return Response.json({ error: "Enter the private audit history password to continue." }, { status: 401, headers });
  }

  const backend = (process.env.BACKEND_SERVICE_URL || process.env.API_INTERNAL_URL || "").replace(/\/+$/, "");
  const apiToken = process.env.INTERNAL_API_TOKEN || "";
  if (!backend || !apiToken) return Response.json({ error: "The audit history service is not configured." }, { status: 503, headers });

  try {
    const incoming = new URL(request.url);
    const type = incoming.searchParams.get("type");
    const id = incoming.searchParams.get("id");
    if ((type && !id) || (id && !["ai", "accessibility"].includes(type))) {
      return Response.json({ error: "Choose a valid audit report to view." }, { status: 400, headers });
    }
    const target = type && id
      ? `${backend}/api/admin/audit-history/${type}/${encodeURIComponent(id)}`
      : `${backend}/api/admin/audit-history`;
    const response = await fetch(target, {
      headers: { "x-api-token": apiToken },
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
    const body = await response.json().catch(() => ({ error: "The audit service returned an unreadable response." }));
    return Response.json(body, { status: response.status, headers });
  } catch {
    return Response.json({ error: "The audit history service could not be reached. Try again." }, { status: 502, headers });
  }
}

export async function DELETE(request) {
  if (!matchesPassword(request.headers.get("x-audit-admin-password"), process.env.AUDIT_HISTORY_ADMIN_PASSWORD || "audithistory")) {
    return Response.json({ error: "Only the owner can delete audit records." }, { status: 401, headers });
  }

  let body;
  try { body = await request.json(); } catch { return Response.json({ error: "Choose an audit record to delete." }, { status: 400, headers }); }
  if (!body?.type || !body?.id || !["ai", "accessibility"].includes(body.type)) {
    return Response.json({ error: "Choose an AI visibility or accessibility audit." }, { status: 400, headers });
  }

  const backend = (process.env.BACKEND_SERVICE_URL || process.env.API_INTERNAL_URL || "").replace(/\/+$/, "");
  const apiToken = process.env.INTERNAL_API_TOKEN || "";
  if (!backend || !apiToken) return Response.json({ error: "The audit history service is not configured." }, { status: 503, headers });

  try {
    const response = await fetch(`${backend}/api/admin/audit-history/${body.type}/${encodeURIComponent(body.id)}`, {
      method: "DELETE",
      headers: { "x-api-token": apiToken },
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
    const result = await response.json().catch(() => ({ error: "The audit service returned an unreadable response." }));
    return Response.json(result, { status: response.status, headers });
  } catch {
    return Response.json({ error: "The audit service could not be reached. Try again." }, { status: 502, headers });
  }
}

export async function PATCH(request) {
  if (!matchesPassword(request.headers.get("x-audit-admin-password"), process.env.AUDIT_HISTORY_ADMIN_PASSWORD || "audithistory")) {
    return Response.json({ error: "Only the owner can update audit findings." }, { status: 401, headers });
  }
  let body;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid finding update." }, { status: 400, headers }); }
  if (!/^[a-f0-9]{24}$/i.test(body?.auditId || "") || !/^[a-f0-9]{24}$/i.test(body?.issueId || "") || !["open", "fixed", "ignored"].includes(body?.status)) {
    return Response.json({ error: "Invalid finding update." }, { status: 400, headers });
  }
  const backend = (process.env.BACKEND_SERVICE_URL || process.env.API_INTERNAL_URL || "").replace(/\/+$/, "");
  const apiToken = process.env.INTERNAL_API_TOKEN || "";
  if (!backend || !apiToken) return Response.json({ error: "The audit history service is not configured." }, { status: 503, headers });
  try {
    const response = await fetch(`${backend}/api/admin/audit-history/${body.auditId}/issues/${body.issueId}`, {
      method: "PATCH",
      headers: { "x-api-token": apiToken, "content-type": "application/json" },
      body: JSON.stringify({ status: body.status }), cache: "no-store", signal: AbortSignal.timeout(20000),
    });
    return Response.json(await response.json(), { status: response.status, headers });
  } catch { return Response.json({ error: "The audit service could not be reached." }, { status: 502, headers }); }
}
