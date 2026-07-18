import { redirect } from "next/navigation";
import { BrandMark } from "@/src/components/brand-mark";
import { OnboardingForm } from "@/src/components/onboarding/onboarding-form";
import { Alert } from "@/src/components/ui/alert";
import { getPublicEnvironment } from "@/src/lib/env";
import { createServerSupabaseClient } from "@/src/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  if (!getPublicEnvironment()) {
    return (
      <main className="grid min-h-screen place-items-center bg-app px-5 py-10">
        <div className="w-full max-w-xl rounded-3xl bg-surface p-7 shadow-card sm:p-10">
          <BrandMark />
          <h1 className="mt-10 text-2xl font-semibold">Kết nối Supabase để tiếp tục</h1>
          <Alert className="mt-5">
            Sao chép <code>.env.example</code> thành <code>.env.local</code>, điền
            URL và publishable key của Supabase, sau đó chạy migrations.
          </Alert>
        </div>
      </main>
    );
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) redirect("/dang-nhap");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/dang-nhap?redirectTo=/onboarding");

  const { data: membership } = await supabase
    .from("memberships")
    .select("id")
    .eq("user_id", user.id)
    .eq("status", "active")
    .limit(1)
    .maybeSingle();

  if (membership) redirect("/app");

  return (
    <main className="min-h-screen bg-app px-5 py-8 sm:px-8 sm:py-12">
      <div className="mx-auto max-w-2xl">
        <BrandMark />
        <div className="mt-12 rounded-3xl border border-border bg-surface p-6 shadow-card sm:p-9">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">
            Thiết lập ban đầu
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-[-0.035em]">
            Tạo workspace của bạn
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted">
            Chỉ mất vài phút để thiết lập thông tin cơ bản. Bạn có thể thay đổi
            mọi cấu hình sau trong trang Quản trị.
          </p>
          <OnboardingForm />
        </div>
      </div>
    </main>
  );
}
