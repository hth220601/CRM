import { NextRequest, NextResponse } from "next/server";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import {
  globalSearch,
  parseGlobalSearchQuery,
} from "@/src/server/queries/search";

export async function GET(request: NextRequest) {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    return NextResponse.json({ error: "Phiên đăng nhập không hợp lệ." }, { status: 401 });
  }
  const parsed = parseGlobalSearchQuery(
    request.nextUrl.searchParams.get("q") ?? "",
  );
  if (!parsed.success) return NextResponse.json({ results: [] });
  try {
    const results = await globalSearch(session.context, parsed.data);
    return NextResponse.json({ results });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Chưa thể tìm kiếm dữ liệu.",
      },
      { status: 403 },
    );
  }
}
