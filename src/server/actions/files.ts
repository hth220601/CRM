"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { recordAuditEvent } from "@/src/lib/audit/record";
import type { ActionResult } from "@/src/lib/errors";
import { hasPermission } from "@/src/lib/permissions";
import {
  validateUploadedFile,
  validateUploadMetadata,
} from "@/src/lib/security/content";
import {
  createServerSupabaseClient,
  createServiceRoleSupabaseClient,
} from "@/src/lib/supabase/server";
import { resolveTenantSession } from "@/src/lib/tenant/context";

const FILE_ENTITY_TYPES = [
  "customer",
  "contact",
  "opportunity",
  "activity",
  "product",
  "quotation",
  "order",
] as const;

const prepareSchema = z.object({
  fileName: z.string().trim().min(1).max(180),
  mimeType: z.string().trim().min(1).max(180),
  sizeBytes: z.coerce.number().int().positive(),
  target: z.string().regex(
    /^(customer|contact|opportunity|activity|product|quotation|order):[0-9a-f-]{36}$/i,
  ),
  categoryId: z
    .preprocess(
      (value) => (value === "" ? undefined : value),
      z.string().uuid().optional(),
    ),
});

const finalizeSchema = z.object({
  attachmentId: z.string().uuid(),
});

const deleteSchema = z.object({
  attachmentId: z.string().uuid(),
  reason: z.string().trim().min(10).max(500),
});

const categorySchema = z.object({
  name: z.string().trim().min(2).max(80),
});

export interface PreparedAttachmentUpload {
  attachmentId: string;
  bucket: string;
  path: string;
  token: string;
  safeFileName: string;
}

export type FileActionState = ActionResult<Record<string, never>>;
export type PrepareFileActionState = ActionResult<PreparedAttachmentUpload>;

function stringValue(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

async function authorize(permission: string) {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    return {
      ok: false as const,
      error: {
        ok: false as const,
        code: "AUTH_REQUIRED" as const,
        error: "Phiên làm việc không hợp lệ.",
      },
    };
  }
  if (!hasPermission(session.context.permissions, permission)) {
    return {
      ok: false as const,
      error: {
        ok: false as const,
        code: "FORBIDDEN" as const,
        error: "Bạn không có quyền thực hiện thao tác tệp này.",
      },
    };
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      ok: false as const,
      error: {
        ok: false as const,
        code: "CONFIGURATION" as const,
        error: "Supabase chưa được cấu hình.",
      },
    };
  }
  return { ok: true as const, context: session.context, supabase };
}

async function removePrivateObject(path: string) {
  try {
    const serviceClient = createServiceRoleSupabaseClient();
    await serviceClient.storage.from("crm-private").remove([path]);
  } catch {
    // Metadata is already inaccessible through RLS. A configured production
    // service role removes the underlying object immediately.
  }
}

async function abandonTrustedUpload(
  organizationId: string,
  userId: string,
  attachmentId: string,
  storagePath: string,
) {
  const serviceClient = createServiceRoleSupabaseClient();
  await serviceClient.storage.from("crm-private").remove([storagePath]);
  return serviceClient.rpc("abandon_attachment_upload", {
    p_organization_id: organizationId,
    p_actor_id: userId,
    p_attachment_id: attachmentId,
  });
}

export async function prepareAttachmentUploadAction(
  formData: FormData,
): Promise<PrepareFileActionState> {
  const parsed = prepareSchema.safeParse({
    fileName: stringValue(formData, "fileName"),
    mimeType: stringValue(formData, "mimeType"),
    sizeBytes: stringValue(formData, "sizeBytes"),
    target: stringValue(formData, "target"),
    categoryId: stringValue(formData, "categoryId"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Thông tin tệp hoặc bản ghi liên kết không hợp lệ.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const metadata = validateUploadMetadata({
    name: parsed.data.fileName,
    size: parsed.data.sizeBytes,
    type: parsed.data.mimeType,
  });
  if (!metadata.ok) {
    return { ok: false, code: "VALIDATION", error: metadata.error };
  }

  const authorized = await authorize("files.write");
  if (!authorized.ok) return authorized.error;
  const { context, supabase } = authorized;

  const [rawEntityType, entityId] = parsed.data.target.split(":");
  const entityType = z.enum(FILE_ENTITY_TYPES).safeParse(rawEntityType);
  if (!entityType.success || !entityId) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Bản ghi liên kết không hợp lệ.",
    };
  }

  const { data: canWrite, error: entityError } = await supabase.rpc(
    "can_write_entity",
    {
      p_organization_id: context.organizationId,
      p_entity_type: entityType.data,
      p_entity_id: entityId,
    },
  );
  if (entityError || canWrite !== true) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: "Bạn không có quyền gắn tệp vào bản ghi đã chọn.",
    };
  }

  if (parsed.data.categoryId) {
    const { data: category, error } = await supabase
      .from("file_categories")
      .select("id")
      .eq("organization_id", context.organizationId)
      .eq("id", parsed.data.categoryId)
      .eq("is_active", true)
      .maybeSingle();
    if (error || !category) {
      return {
        ok: false,
        code: "VALIDATION",
        error: "Phân loại tệp không tồn tại hoặc đã ngừng sử dụng.",
      };
    }
  }

  const attachmentId = crypto.randomUUID();
  const storagePath = [
    context.organizationId,
    entityType.data,
    entityId,
    attachmentId,
    metadata.safeFileName,
  ].join("/");

  let serviceClient;
  try {
    serviceClient = createServiceRoleSupabaseClient();
  } catch {
    return {
      ok: false,
      code: "CONFIGURATION",
      error: "Kho tệp riêng tư chưa được cấu hình cho tác vụ server.",
    };
  }

  const { error: reservationError } = await serviceClient.rpc(
    "reserve_attachment_upload",
    {
      p_organization_id: context.organizationId,
      p_actor_id: context.userId,
      p_attachment_id: attachmentId,
      p_category_id: parsed.data.categoryId ?? null,
      p_storage_path: storagePath,
      p_original_file_name: metadata.safeFileName,
      p_mime_type: metadata.mimeType,
      p_size_bytes: parsed.data.sizeBytes,
      p_entity_type: entityType.data,
      p_entity_id: entityId,
    },
  );
  if (reservationError) {
    return {
      ok: false,
      code: reservationError.code === "P0001" ? "CONFLICT" : "INTERNAL",
      error:
        reservationError.code === "P0001"
          ? "Workspace đã đạt giới hạn dung lượng lưu trữ."
          : `Chưa thể khởi tạo tệp: ${reservationError.message}`,
    };
  }

  const { data: signedUpload, error: signedError } = await serviceClient.storage
    .from("crm-private")
    .createSignedUploadUrl(storagePath, { upsert: false });
  if (signedError || !signedUpload?.token) {
    await abandonTrustedUpload(
      context.organizationId,
      context.userId,
      attachmentId,
      storagePath,
    );
    return {
      ok: false,
      code: "INTERNAL",
      error: "Chưa thể cấp phiên tải tệp riêng tư.",
    };
  }

  return {
    ok: true,
    data: {
      attachmentId,
      bucket: "crm-private",
      path: storagePath,
      token: signedUpload.token,
      safeFileName: metadata.safeFileName,
    },
  };
}

export async function finalizeAttachmentUploadAction(
  attachmentId: string,
): Promise<FileActionState> {
  const parsed = finalizeSchema.safeParse({ attachmentId });
  if (!parsed.success) {
    return { ok: false, code: "VALIDATION", error: "Mã tệp không hợp lệ." };
  }
  const authorized = await authorize("files.write");
  if (!authorized.ok) return authorized.error;
  const { context, supabase } = authorized;

  const { data: attachment, error: attachmentError } = await supabase
    .from("attachments")
    .select(
      "id, storage_bucket, storage_path, original_file_name, mime_type, size_bytes, status",
    )
    .eq("organization_id", context.organizationId)
    .eq("id", parsed.data.attachmentId)
    .eq("status", "pending")
    .single();
  if (attachmentError || !attachment) {
    return {
      ok: false,
      code: "NOT_FOUND",
      error: "Không tìm thấy phiên tải tệp đang chờ xác nhận.",
    };
  }

  let serviceClient;
  try {
    serviceClient = createServiceRoleSupabaseClient();
  } catch {
    return {
      ok: false,
      code: "CONFIGURATION",
      error: "Kho tệp riêng tư chưa được cấu hình cho tác vụ server.",
    };
  }

  const { data: downloaded, error: downloadError } = await serviceClient.storage
    .from(attachment.storage_bucket as string)
    .download(attachment.storage_path as string);
  if (downloadError || !downloaded) {
    return {
      ok: false,
      code: "CONFLICT",
      error: "Tệp chưa được tải lên kho riêng tư.",
    };
  }

  const bytes = await downloaded.arrayBuffer();
  const file = new File([bytes], attachment.original_file_name as string, {
    type: attachment.mime_type as string,
  });
  const validation = await validateUploadedFile(file);
  if (
    !validation.ok ||
    file.size !== Number(attachment.size_bytes)
  ) {
    await abandonTrustedUpload(
      context.organizationId,
      context.userId,
      parsed.data.attachmentId,
      attachment.storage_path as string,
    );
    return {
      ok: false,
      code: "VALIDATION",
      error: validation.ok
        ? "Dung lượng tệp tải lên không khớp thông tin ban đầu."
        : validation.error,
    };
  }

  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const checksum = Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  const { error: finalizeError } = await serviceClient.rpc(
    "finalize_attachment_upload",
    {
      p_organization_id: context.organizationId,
      p_actor_id: context.userId,
      p_attachment_id: parsed.data.attachmentId,
      p_actual_size_bytes: file.size,
      p_actual_mime_type: validation.mimeType,
      p_checksum_sha256: checksum,
    },
  );
  if (finalizeError) {
    return {
      ok: false,
      code: "INTERNAL",
      error: `Chưa thể hoàn tất tệp: ${finalizeError.message}`,
    };
  }

  await recordAuditEvent({
    organizationId: context.organizationId,
    action: "file_upload",
    entityType: "attachment",
    entityId: parsed.data.attachmentId,
    metadata: {
      fileName: validation.safeFileName,
      mimeType: validation.mimeType,
      sizeBytes: file.size,
      checksumSha256: checksum,
    },
  });
  revalidatePath("/app/tep");
  return {
    ok: true,
    data: {},
    message: "Tệp đã được kiểm tra và lưu trong kho riêng tư.",
  };
}

export async function cancelPreparedAttachmentAction(
  attachmentId: string,
): Promise<FileActionState> {
  const parsed = finalizeSchema.safeParse({ attachmentId });
  if (!parsed.success) {
    return { ok: false, code: "VALIDATION", error: "Mã tệp không hợp lệ." };
  }
  const authorized = await authorize("files.write");
  if (!authorized.ok) return authorized.error;
  const { context, supabase } = authorized;
  const { data: attachment } = await supabase
    .from("attachments")
    .select("storage_path")
    .eq("organization_id", context.organizationId)
    .eq("id", parsed.data.attachmentId)
    .eq("status", "pending")
    .maybeSingle();
  let error: { message?: string } | null = null;
  try {
    if (attachment?.storage_path) {
      const result = await abandonTrustedUpload(
        context.organizationId,
        context.userId,
        parsed.data.attachmentId,
        attachment.storage_path as string,
      );
      error = result.error;
    } else {
      error = { message: "pending attachment not found" };
    }
  } catch {
    error = { message: "trusted backend is not configured" };
  }
  if (error) {
    return {
      ok: false,
      code: "INTERNAL",
      error: "Chưa thể hủy phiên tải tệp.",
    };
  }
  revalidatePath("/app/tep");
  return { ok: true, data: {} };
}

export async function deleteAttachmentAction(
  _previous: FileActionState,
  formData: FormData,
): Promise<FileActionState> {
  const parsed = deleteSchema.safeParse({
    attachmentId: stringValue(formData, "attachmentId"),
    reason: stringValue(formData, "reason"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Cần nhập lý do xóa ít nhất 10 ký tự.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  const authorized = await authorize("files.write");
  if (!authorized.ok) return authorized.error;
  const { context, supabase } = authorized;

  const { data: attachment, error: findError } = await supabase
    .from("attachments")
    .select("id, storage_path")
    .eq("organization_id", context.organizationId)
    .eq("id", parsed.data.attachmentId)
    .neq("status", "deleted")
    .single();
  if (findError || !attachment) {
    return { ok: false, code: "NOT_FOUND", error: "Không tìm thấy tệp." };
  }

  const { error } = await supabase.rpc("soft_delete_attachment", {
    p_organization_id: context.organizationId,
    p_attachment_id: parsed.data.attachmentId,
    p_reason: parsed.data.reason,
  });
  if (error) {
    return {
      ok: false,
      code: "FORBIDDEN",
      error: `Chưa thể xóa tệp: ${error.message}`,
    };
  }

  await recordAuditEvent({
    organizationId: context.organizationId,
    action: "file_delete",
    entityType: "attachment",
    entityId: parsed.data.attachmentId,
    reason: parsed.data.reason,
  });
  await removePrivateObject(attachment.storage_path as string);
  revalidatePath("/app/tep");
  return {
    ok: true,
    data: {},
    message: "Đã xóa tệp và ghi nhật ký kiểm toán.",
  };
}

export async function createFileCategoryAction(
  _previous: FileActionState,
  formData: FormData,
): Promise<FileActionState> {
  const parsed = categorySchema.safeParse({
    name: stringValue(formData, "name"),
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Tên phân loại phải có từ 2 đến 80 ký tự.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  const authorized = await authorize("settings.manage");
  if (!authorized.ok) return authorized.error;
  const { context, supabase } = authorized;
  const key = parsed.data.name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
  if (!key) {
    return {
      ok: false,
      code: "VALIDATION",
      error: "Tên phân loại chưa tạo được mã hợp lệ.",
    };
  }
  const { error } = await supabase.from("file_categories").insert({
    organization_id: context.organizationId,
    key,
    name: parsed.data.name,
    is_active: true,
    created_by: context.userId,
    updated_by: context.userId,
  });
  if (error) {
    return {
      ok: false,
      code: error.code === "23505" ? "CONFLICT" : "INTERNAL",
      error:
        error.code === "23505"
          ? "Phân loại này đã tồn tại."
          : `Chưa thể tạo phân loại: ${error.message}`,
    };
  }
  revalidatePath("/app/tep");
  return {
    ok: true,
    data: {},
    message: "Đã thêm phân loại tệp.",
  };
}
