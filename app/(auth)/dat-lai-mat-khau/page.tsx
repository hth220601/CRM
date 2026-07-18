import type { Metadata } from "next";
import { AuthShell } from "@/src/components/auth/auth-shell";
import { UpdatePasswordForm } from "@/src/components/auth/update-password-form";

export const metadata: Metadata = {
  title: "Đặt lại mật khẩu",
};

export default function UpdatePasswordPage() {
  return (
    <AuthShell
      eyebrow="Bảo mật tài khoản"
      title="Tạo mật khẩu mới"
      description="Sử dụng ít nhất 10 ký tự, bao gồm chữ hoa, chữ thường và chữ số."
    >
      <UpdatePasswordForm />
    </AuthShell>
  );
}
