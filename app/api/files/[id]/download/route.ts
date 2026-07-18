import { NextResponse } from "next/server";
import { hasPermission } from "@/src/lib/permissions";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";
import { resolveTenantSession } from "@/src/lib/tenant/context";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    return NextResponse.json({ error: "Chưa đăng nhập." }, { status: 401 });
  }
  if (!hasPermission(session.context.permissions, "files.read")) {
    return NextResponse.json(
      { error: "Bạn không có quyền tải tệp." },
      { status: 403 },
    );
  }
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Mã tệp không hợp lệ." }, { status: 400 });
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase chưa được cấu hình." },
      { status: 503 },
    );
  }

  const { data: attachment, error } = await supabase
    .from("attachments")
    .select("storage_bucket, storage_path, original_file_name, status")
    .eq("organization_id", session.context.organizationId)
    .eq("id", id)
    .eq("status", "available")
    .single();
  if (error || !attachment) {
    return NextResponse.json(
      { error: "Không tìm thấy tệp trong phạm vi được phép." },
      { status: 404 },
    );
  }

  const { data: signed, error: signedError } = await supabase.storage
    .from(attachment.storage_bucket as string)
    .createSignedUrl(attachment.storage_path as string, 60, {
      download: attachment.original_file_name as string,
    });
  if (signedError || !signed?.signedUrl) {
    return NextResponse.json(
      { error: "Chưa thể tạo liên kết tải xuống ngắn hạn." },
      { status: 500 },
    );
  }

  const response = NextResponse.redirect(signed.signedUrl, 307);
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  return response;
}
