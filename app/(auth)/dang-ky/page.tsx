import type { Metadata } from "next";
import { AuthShell } from "@/src/components/auth/auth-shell";
import { SignupForm } from "@/src/components/auth/signup-form";

export const metadata: Metadata = {
  title: "Tạo tài khoản",
  description: "Tạo tài khoản và workspace BioCRM mới.",
};

export default function SignupPage() {
  return (
    <AuthShell
      eyebrow="Bắt đầu với BioCRM"
      title="Tạo workspace cho doanh nghiệp"
      description="Dùng thử với đội ngũ của bạn. Dữ liệu của mỗi doanh nghiệp được cô lập ngay từ lớp database."
    >
      <SignupForm />
    </AuthShell>
  );
}

