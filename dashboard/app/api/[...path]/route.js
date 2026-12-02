const configuredBackend = process.env.BACKEND_SERVICE_URL || process.env.API_INTERNAL_URL;
const backendBase = (configuredBackend || (process.env.NODE_ENV === "development" ? "http://localhost:8000" : "")).replace(/\/+$/, "");
const apiToken = process.env.INTERNAL_API_TOKEN || (process.env.NODE_ENV === "development" ? "dev-token" : "");

async function proxy(request, context) {
  if (!backendBase) {
    return Response.json({ error: "The backend service URL is not configured. Check the backend service binding or API_INTERNAL_URL, then redeploy." }, { status: 503 });
  }
  if (!apiToken) {
    return Response.json({ error: "INTERNAL_API_TOKEN is not configured for the dashboard. Set the same secret used by the backend, then redeploy." }, { status: 503 });
  }

  try {
    const params = await context.params;
    const path = (params.path || []).join("/");
    const incoming = new URL(request.url);
    const target = `${backendBase}/api/${path}${incoming.search}`;
    const headers = new Headers();
    headers.set("x-api-token", apiToken);
    const auditOwner = request.headers.get("x-audit-owner");
    if (auditOwner) headers.set("x-audit-owner", auditOwner);
    const contentType = request.headers.get("content-type");
    if (contentType) headers.set("content-type", contentType);
    const init = { method: request.method, headers, cache: "no-store" };
    if (!["GET", "HEAD"].includes(request.method)) init.body = await request.text();

    const response = await fetch(target, init);
    if (response.status === 401) {
      return Response.json(
        { error: "The API rejected the dashboard token. Ensure INTERNAL_API_TOKEN is set to the same value for the dashboard and backend services, then redeploy." },
        { status: 401, headers: { "cache-control": "no-store" } },
      );
    }
    const body = await response.arrayBuffer();
    return new Response(body, {
      status: response.status,
      headers: {
        "content-type": response.headers.get("content-type") || "application/json",
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return Response.json({ error: `Backend proxy failed. Check API_INTERNAL_URL, API availability, and service binding. ${error.message}` }, { status: 502 });
  }
}

export const GET = proxy;
export const POST = proxy;
export const DELETE = proxy;
export const PATCH = proxy;
