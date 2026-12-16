import { NextResponse } from "next/server";

export function middleware(request) {
  const view = request.nextUrl.searchParams.get("view");
  if (view !== "audit" && view !== "accessibility") return NextResponse.next();
  const target = request.nextUrl.clone();
  target.pathname = view === "audit" ? "/ai-visibility-audit" : "/accessibility-audit";
  target.searchParams.delete("view");
  return NextResponse.redirect(target, 308);
}

export const config = { matcher: ["/"] };
