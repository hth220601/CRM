import type { Metadata } from "next";
import { AuthShell } from "@/src/components/auth/auth-shell";
import { EmailActionForm } from "@/src/components/auth/email-action-form";
import { requestPasswordResetAction } from "@/src/server/actions/auth";

export const metadata: Metadata = {
  title: "Quên mật khẩu",
};

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      eyebrow="Khôi phục tài khoản"
      title="Đặt lại mật khẩu"
      description="Nhập email công việc. Chúng tôi sẽ gửi hướng dẫn an toàn nếu tài khoản tồn tại."
    >
      <EmailActionForm
        action={requestPasswordResetAction}
        submitLabel="Gửi hướng dẫn"
        pendingLabel="Đang gửi..."
      />
    </AuthShell>
  );
}

