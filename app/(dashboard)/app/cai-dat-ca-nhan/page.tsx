import { redirect } from "next/navigation";
import { PageHeader } from "@/src/components/entity/page-header";
import { PersonalSettingsForm } from "@/src/components/profile/personal-settings-form";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { getPersonalSettings } from "@/src/server/queries/profile";

export const dynamic = "force-dynamic";

export default async function PersonalSettingsPage() {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect("/dang-nhap?redirectTo=/app/cai-dat-ca-nhan");
  }
  const data = await getPersonalSettings(session.context);
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Tài khoản"
        title="Cài đặt cá nhân"
        description="Quản lý cách bạn xuất hiện trong BioCRM và những sự kiện cần nhận thông báo."
      />
      <PersonalSettingsForm data={data} />
    </div>
  );
}
