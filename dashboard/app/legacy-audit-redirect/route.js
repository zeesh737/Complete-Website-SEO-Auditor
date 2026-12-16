import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export function GET(request) {
  const target = new URL(request.url);
  const view = target.searchParams.get("view");
  if (view !== "audit" && view !== "accessibility") {
    return new NextResponse("Not found", { status: 404 });
  }
  target.pathname = view === "audit" ? "/ai-visibility-audit" : "/accessibility-audit";
  target.searchParams.delete("view");
  return new NextResponse(null, { status: 308, headers: { Location: target.pathname + target.search } });
}
