const configuredBackend = process.env.BACKEND_SERVICE_URL || process.env.API_INTERNAL_URL;
const backendBase = (configuredBackend || (process.env.NODE_ENV === "development" ? "http://localhost:8000" : "")).replace(/\/+$/, "");
const apiToken = process.env.INTERNAL_API_TOKEN || (process.env.NODE_ENV === "development" ? "dev-token" : "");
const identityCookie = "audit_user";
const validIdentity = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value || "");

function visitorIdentity(request) {
  const cookieHeader = request.headers.get("cookie") || "";
  const cookieValue = cookieHeader.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${identityCookie}=`))?.slice(identityCookie.length + 1) || "";
  const identity = validIdentity(cookieValue) ? cookieValue : crypto.randomUUID();
  const isSecure = request.headers.get("x-forwarded-proto") === "https:" || new URL(request.url).protocol === "https:";
  return {
    identity,
    setCookie: identity === cookieValue ? null : `${identityCookie}=${identity}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax${isSecure ? "; Secure" : ""}`,
  };
}

export const runtime = "nodejs";

async function proxy(request, context) {
  const visitor = visitorIdentity(request);
  const responseHeaders = new Headers({ "cache-control": "no-store" });
  if (visitor.setCookie) responseHeaders.set("set-cookie", visitor.setCookie);
  if (!backendBase) {
    return Response.json({ error: "The backend service URL is not configured. Check the backend service binding or API_INTERNAL_URL, then redeploy." }, { status: 503, headers: responseHeaders });
  }
  if (!apiToken) {
    return Response.json({ error: "INTERNAL_API_TOKEN is not configured for the dashboard. Set the same secret used by the backend, then redeploy." }, { status: 503, headers: responseHeaders });
  }

  try {
    const params = await context.params;
    const path = (params.path || []).join("/");
    const incoming = new URL(request.url);
    const target = `${backendBase}/api/${path}${incoming.search}`;
    const headers = new Headers();
    headers.set("x-api-token", apiToken);
    // Use the server-issued, HTTP-only cookie identity; never trust a caller-supplied owner header.
    headers.set("x-audit-owner", visitor.identity);
    const contentType = request.headers.get("content-type");
    if (contentType) headers.set("content-type", contentType);
    const init = { method: request.method, headers, cache: "no-store" };
    if (!["GET", "HEAD"].includes(request.method)) init.body = await request.text();

    const response = await fetch(target, init);
    if (response.status === 401) {
      return Response.json(
        { error: "The API rejected the dashboard token. Ensure INTERNAL_API_TOKEN is set to the same value for the dashboard and backend services, then redeploy." },
        { status: 401, headers: responseHeaders },
      );
    }
    const body = await response.arrayBuffer();
    responseHeaders.set("content-type", response.headers.get("content-type") || "application/json");
    return new Response(body, {
      status: response.status,
      headers: responseHeaders,
    });
  } catch (error) {
    return Response.json({ error: `Backend proxy failed. Check API_INTERNAL_URL, API availability, and service binding. ${error.message}` }, { status: 502, headers: responseHeaders });
  }
}

export const GET = proxy;
export const POST = proxy;
export const DELETE = proxy;
export const PATCH = proxy;
