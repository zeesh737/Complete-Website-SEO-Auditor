const BACKEND = process.env.API_INTERNAL_URL || 'http://localhost:8000';
async function proxy(request, context) {
  const params = await context.params;
  const path = (params.path || []).join('/');
  const incoming = new URL(request.url);
  const target = `${BACKEND}/api/${path}${incoming.search}`;
  const headers = new Headers();
  headers.set('x-api-token', process.env.INTERNAL_API_TOKEN || '');
  const contentType = request.headers.get('content-type');
  if (contentType) headers.set('content-type', contentType);
  const init = { method: request.method, headers, cache: 'no-store' };
  if (!['GET','HEAD'].includes(request.method)) init.body = await request.text();
  try {
    const response = await fetch(target, init);
    return new Response(response.body, { status: response.status, headers: {
      'content-type': response.headers.get('content-type') || 'application/json',
      'cache-control': 'no-store'
    }});
  } catch (error) {
    return Response.json({ error: `Backend proxy failed: ${error.message}` }, { status: 502 });
  }
}
export const GET = proxy;
export const POST = proxy;
export const DELETE = proxy;
export const PATCH = proxy;
