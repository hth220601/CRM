import { NextRequest, NextResponse } from "next/server";
import { hasPermission } from "@/src/lib/permissions";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { getCustomerQuickActions } from "@/src/server/services/customers";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    return NextResponse.json({ error: "Phiên đăng nhập không hợp lệ." }, { status: 401 });
  }
  if (!hasPermission(session.context.permissions, "customers.read")) {
    return NextResponse.json({ error: "Bạn không có quyền xem khách hàng." }, { status: 403 });
  }
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Khách hàng không hợp lệ." }, { status: 400 });
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase chưa được cấu hình." }, { status: 503 });
  }
  const { data: customer, error } = await supabase
    .from("customers")
    .select(
      "id,code,name,short_name,tax_id,phone,email,website,province,status,tags_cache,owner_membership_id,team_id,last_interaction_at,last_purchase_at,total_revenue,total_receivable",
    )
    .eq("organization_id", session.context.organizationId)
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (error || !customer) {
    return NextResponse.json({ error: "Không tìm thấy khách hàng." }, { status: 404 });
  }

  const [orders, opportunities, nextActivity] = await Promise.all([
    supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", session.context.organizationId)
      .eq("customer_id", id)
      .is("deleted_at", null),
    supabase
      .from("opportunities")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", session.context.organizationId)
      .eq("customer_id", id)
      .is("deleted_at", null)
      .is("closed_at", null),
    supabase
      .from("activities")
      .select("title,due_at")
      .eq("organization_id", session.context.organizationId)
      .eq("customer_id", id)
      .is("deleted_at", null)
      .neq("status", "completed")
      .order("due_at", { ascending: true, nullsFirst: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const canViewFinance = hasPermission(
    session.context.permissions,
    "customer_financial_summary.view",
  );
  return NextResponse.json({
    customer: {
      id: customer.id,
      code: customer.code,
      name: customer.name,
      shortName: customer.short_name,
      taxId: customer.tax_id,
      phone: customer.phone,
      email: customer.email,
      website: customer.website,
      province: customer.province,
      status: customer.status,
      tags: customer.tags_cache,
      lastInteractionAt: customer.last_interaction_at,
      lastPurchaseAt: customer.last_purchase_at,
      orderCount: orders.count ?? 0,
      openOpportunityCount: opportunities.count ?? 0,
      nextActivity: nextActivity.data,
      financial: canViewFinance
        ? {
            totalRevenue: customer.total_revenue,
            totalReceivable: customer.total_receivable,
            currencyCode: session.context.currencyCode,
          }
        : null,
      quickActions: getCustomerQuickActions(session.context, id).slice(0, 5),
    },
  });
}
