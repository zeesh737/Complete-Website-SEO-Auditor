import { timingSafeEqual } from "node:crypto";

export const dynamic = "force-dynamic";

const noStore = { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow, noarchive" };

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ""));
  const b = Buffer.from(String(right || ""));
  return a.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Enter the infrastructure health password." }, { status: 400, headers: noStore });
  }

  const expected = process.env.INFRA_HEALTH_PASSWORD || "infrahealth";
  if (!safeEqual(body?.password, expected)) {
    return Response.json({ error: "That password is not correct." }, { status: 401, headers: noStore });
  }
  return Response.json({ unlocked: true }, { headers: noStore });
}

export async function GET(request) {
  const expected = process.env.INFRA_HEALTH_PASSWORD || "infrahealth";
  if (!safeEqual(request.headers.get("x-infra-health-password"), expected)) {
    return Response.json({ error: "Enter the infrastructure health password to continue." }, { status: 401, headers: noStore });
  }

  const backend = (process.env.BACKEND_SERVICE_URL || process.env.API_INTERNAL_URL || "").replace(/\/+$/, "");
  const privateToken = process.env.PRIVATE_HEALTH_TOKEN || "";
  if (!backend || !privateToken) {
    return Response.json({ error: "Private diagnostics are not configured for this dashboard service." }, { status: 503, headers: noStore });
  }

  try {
    const response = await fetch(`${backend}/api/private-health/${encodeURIComponent(privateToken)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
    const body = await response.json().catch(() => ({ error: "The diagnostics service returned an unreadable response." }));
    // Degraded health is still useful dashboard data (for example, an offline worker).
    return Response.json(body, { status: body?.status ? 200 : response.status, headers: noStore });
  } catch {
    return Response.json({ error: "The diagnostics service could not be reached. Check the API service and try again." }, { status: 502, headers: noStore });
  }
}
