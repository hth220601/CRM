import { redirect } from "next/navigation";
import { AuthShell } from "@/src/components/auth/auth-shell";
import { LoginForm } from "@/src/components/auth/login-form";
import { getCurrentUser } from "@/src/lib/auth/user";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await getCurrentUser();
  if (user) redirect("/app");

  return (
    <AuthShell
      eyebrow="Chào mừng trở lại"
      title="Đăng nhập vào không gian làm việc"
      description="Theo dõi khách hàng, cơ hội, báo giá và công nợ trong một trải nghiệm thống nhất."
    >
      <LoginForm />
    </AuthShell>
  );
}
