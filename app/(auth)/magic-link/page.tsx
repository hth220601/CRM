import type { Metadata } from "next";
import { AuthShell } from "@/src/components/auth/auth-shell";
import { EmailActionForm } from "@/src/components/auth/email-action-form";
import { requestMagicLinkAction } from "@/src/server/actions/auth";

export const metadata: Metadata = {
  title: "Đăng nhập bằng magic link",
};

export default function MagicLinkPage() {
  return (
    <AuthShell
      eyebrow="Đăng nhập không mật khẩu"
      title="Nhận magic link qua email"
      description="Liên kết chỉ dùng một lần và sẽ hết hạn để bảo vệ tài khoản của bạn."
    >
      <EmailActionForm
        action={requestMagicLinkAction}
        submitLabel="Gửi magic link"
        pendingLabel="Đang gửi..."
      />
    </AuthShell>
  );
}

