import type { Metadata } from "next";
import { AuthShell } from "@/src/components/auth/auth-shell";
import { LoginForm } from "@/src/components/auth/login-form";

export const metadata: Metadata = {
  title: "Đăng nhập",
  description: "Đăng nhập an toàn vào BioCRM.",
};

const errorMessages: Record<string, string> = {
  "invalid-link": "Liên kết đăng nhập đã hết hạn hoặc không hợp lệ.",
  configuration: "Hệ thống xác thực chưa được cấu hình.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ redirectTo?: string; error?: string }>;
}) {
  const parameters = await searchParams;

  return (
    <AuthShell
      eyebrow="Chào mừng trở lại"
      title="Đăng nhập vào không gian làm việc"
      description="Theo dõi khách hàng, cơ hội, báo giá và công nợ trong một trải nghiệm thống nhất."
    >
      <LoginForm
        redirectTo={parameters.redirectTo}
        externalError={
          parameters.error ? errorMessages[parameters.error] : undefined
        }
      />
    </AuthShell>
  );
}

