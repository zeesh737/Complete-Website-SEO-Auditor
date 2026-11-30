const configuredBackend = process.env.API_INTERNAL_URL;
const backendBase = (configuredBackend || (process.env.NODE_ENV === "development" ? "http://localhost:8000" : "")).replace(/\/+$/, "");
const apiToken = process.env.INTERNAL_API_TOKEN || (process.env.NODE_ENV === "development" ? "dev-token" : "");

async function proxy(request, context) {
  if (!backendBase) {
    return Response.json({ error: "API_INTERNAL_URL is not configured. Set it to the deployed API base URL, then redeploy the dashboard." }, { status: 503 });
  }
  if (!apiToken) {
    return Response.json({ error: "INTERNAL_API_TOKEN is not configured for the dashboard. Set the same secret used by the API, then redeploy." }, { status: 503 });
  }

  try {
    const params = await context.params;
    const path = (params.path || []).join("/");
    const incoming = new URL(request.url);
    const target = `${backendBase}/api/${path}${incoming.search}`;
    const headers = new Headers();
    headers.set("x-api-token", apiToken);
    const contentType = request.headers.get("content-type");
    if (contentType) headers.set("content-type", contentType);
    const init = { method: request.method, headers, cache: "no-store" };
    if (!["GET", "HEAD"].includes(request.method)) init.body = await request.text();

    const response = await fetch(target, init);
    const body = await response.arrayBuffer();
    return new Response(body, {
      status: response.status,
      headers: {
        "content-type": response.headers.get("content-type") || "application/json",
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return Response.json({ error: `Backend proxy failed. Check API_INTERNAL_URL, API availability, and server logs. ${error.message}` }, { status: 502 });
  }
}

export const GET = proxy;
export const POST = proxy;
export const DELETE = proxy;
export const PATCH = proxy;
