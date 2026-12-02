import { NextResponse } from "next/server";

const identityCookie = "audit_user";
const validIdentity = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value || "");

export function middleware(request) {
  const savedIdentity = request.cookies.get(identityCookie)?.value;
  const identity = validIdentity(savedIdentity) ? savedIdentity : crypto.randomUUID();
  const headers = new Headers(request.headers);
  // Always replace any client supplied header with the server issued cookie identity.
  headers.set("x-audit-owner", identity);
  const response = NextResponse.next({ request: { headers } });
  if (identity !== savedIdentity) {
    response.cookies.set(identityCookie, identity, {
      httpOnly: true,
      sameSite: "lax",
      secure: request.nextUrl.protocol === "https:",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
