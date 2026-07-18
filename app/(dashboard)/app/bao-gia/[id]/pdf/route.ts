import { isFeatureEnabled } from "@/src/lib/entitlements";
import { hasPermission } from "@/src/lib/permissions";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { renderQuotationPdf } from "@/src/server/pdf/quotation";
import { getQuotationDetail } from "@/src/server/queries/quotations";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const session = await resolveTenantSession();
  if (
    session.status !== "ready" ||
    !hasPermission(session.context.permissions, "quotations.export")
  ) {
    return new Response("Forbidden", { status: 403 });
  }
  const supabase = await createServerSupabaseClient();
  if (
    !supabase ||
    !(await isFeatureEnabled(supabase, session.context.organizationId, "exports"))
  ) {
    return new Response("Export feature unavailable", { status: 403 });
  }
  const quote = await getQuotationDetail(session.context, id);
  if (!quote?.currentVersion) return new Response("Not found", { status: 404 });
  const pdf = await renderQuotationPdf(quote);
  await supabase.rpc("record_quotation_send", {
    p_organization_id: session.context.organizationId,
    p_quotation_id: quote.id,
    p_quotation_version_id: quote.currentVersion.id,
    p_channel: "download",
    p_recipient: null,
    p_provider_message_id: null,
    p_status: "downloaded",
    p_metadata: {},
  });
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${quote.number}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
