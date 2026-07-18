import type { ActiveTenantContext } from "@/src/lib/tenant/context";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";

export const NOTIFICATION_EVENTS = [
  {
    key: "customer_assigned",
    label: "Được giao khách hàng",
    description: "Khi một khách hàng được giao cho bạn.",
  },
  {
    key: "activity_assigned",
    label: "Được giao hoạt động",
    description: "Nhiệm vụ, cuộc gọi hoặc lịch hẹn mới.",
  },
  {
    key: "activity_due",
    label: "Hoạt động sắp tới hạn",
    description: "Nhắc trước hạn hoàn thành.",
  },
  {
    key: "activity_overdue",
    label: "Hoạt động quá hạn",
    description: "Công việc chưa hoàn tất sau hạn.",
  },
  {
    key: "opportunity_stage_changed",
    label: "Cơ hội đổi giai đoạn",
    description: "Pipeline của cơ hội liên quan thay đổi.",
  },
  {
    key: "quotation_approval",
    label: "Báo giá cần duyệt",
    description: "Yêu cầu duyệt hoặc kết quả duyệt báo giá.",
  },
  {
    key: "quotation_expiring",
    label: "Báo giá sắp hết hạn",
    description: "Báo giá đã gửi gần đến ngày hiệu lực cuối.",
  },
  {
    key: "order_payment_due",
    label: "Đơn hàng tới hạn thanh toán",
    description: "Lịch thanh toán của đơn hàng sắp đến.",
  },
  {
    key: "receivable_overdue",
    label: "Công nợ quá hạn",
    description: "Khoản phải thu chưa được thanh toán đúng hạn.",
  },
  {
    key: "comment_mention",
    label: "Bình luận & nhắc tên",
    description: "Có trao đổi nội bộ liên quan đến bạn.",
  },
  {
    key: "invitation",
    label: "Lời mời workspace",
    description: "Trạng thái lời mời tham gia doanh nghiệp.",
  },
] as const;

export interface PersonalSettingsData {
  displayName: string;
  timezone: string;
  preferences: Array<{
    key: string;
    label: string;
    description: string;
    inAppEnabled: boolean;
    emailEnabled: boolean;
  }>;
}

export interface MentionableMember {
  userId: string;
  displayName: string;
}

export async function getMentionableMembers(
  context: ActiveTenantContext,
): Promise<MentionableMember[]> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");
  const { data, error } = await supabase.rpc("list_mentionable_members", {
    p_organization_id: context.organizationId,
  });
  if (error) {
    throw new Error(`Không thể tải danh sách thành viên: ${error.message}`);
  }
  return (Array.isArray(data) ? data : []).flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const row = entry as Record<string, unknown>;
    if (
      typeof row.user_id !== "string" ||
      typeof row.display_name !== "string"
    ) {
      return [];
    }
    return [{ userId: row.user_id, displayName: row.display_name }];
  });
}

export async function getPersonalSettings(
  context: ActiveTenantContext,
): Promise<PersonalSettingsData> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) throw new Error("Supabase chưa được cấu hình.");
  const [profileResult, preferenceResult] = await Promise.all([
    supabase
      .from("profiles")
      .select("display_name, timezone")
      .eq("id", context.userId)
      .single(),
    supabase
      .from("notification_preferences")
      .select("event_key, in_app_enabled, email_enabled")
      .eq("organization_id", context.organizationId)
      .eq("user_id", context.userId),
  ]);
  if (profileResult.error || preferenceResult.error) {
    throw new Error(
      `Không thể tải cài đặt cá nhân: ${
        profileResult.error?.message ?? preferenceResult.error?.message
      }`,
    );
  }
  const preferenceByKey = new Map(
    (preferenceResult.data ?? []).map((row) => [
      row.event_key as string,
      {
        inAppEnabled: Boolean(row.in_app_enabled),
        emailEnabled: Boolean(row.email_enabled),
      },
    ]),
  );
  return {
    displayName:
      (profileResult.data.display_name as string | null) ??
      context.displayName,
    timezone:
      (profileResult.data.timezone as string | null) ?? context.timezone,
    preferences: NOTIFICATION_EVENTS.map((event) => ({
      ...event,
      inAppEnabled:
        preferenceByKey.get(event.key)?.inAppEnabled ?? true,
      emailEnabled:
        preferenceByKey.get(event.key)?.emailEnabled ?? false,
    })),
  };
}
