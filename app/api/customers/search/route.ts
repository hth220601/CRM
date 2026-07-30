import { NextRequest, NextResponse } from "next/server";
import { hasPermission } from "@/src/lib/permissions";
import { consumeRateLimit } from "@/src/lib/security/request";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { resolveTenantSession } from "@/src/lib/tenant/context";

export async function GET(request: NextRequest) {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    return NextResponse.json({ error: "Phiên đăng nhập không hợp lệ." }, { status: 401 });
  }
  if (!hasPermission(session.context.permissions, "customers.read")) {
    return NextResponse.json({ error: "Bạn không có quyền xem khách hàng." }, { status: 403 });
  }
  const query = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 120);
  if (query.length === 1) {
    return NextResponse.json({ results: [] });
  }
  try {
    await consumeRateLimit({
      bucket: "search",
      key: session.context.userId,
      limit: 90,
      windowSeconds: 60,
    });
    const supabase = await createServerSupabaseClient();
    if (!supabase) throw new Error("Supabase chưa được cấu hình.");
    const { data, error } = await supabase.rpc("search_customers", {
      p_organization_id: session.context.organizationId,
      p_query: query,
      p_limit: 20,
    });
    if (error) throw new Error(error.message);
    return NextResponse.json({ results: data ?? [] });
  } catch {
    return NextResponse.json(
      { error: "Chưa thể tìm khách hàng. Vui lòng thử lại." },
      { status: 500 },
    );
  }
}
