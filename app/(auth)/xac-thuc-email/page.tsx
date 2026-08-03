import type { Metadata } from "next";
import { AuthShell } from "@/src/components/auth/auth-shell";
import { VerificationWaiting } from "@/src/components/auth/verification-waiting";
import { emailSchema } from "@/src/lib/validation/auth";

export const metadata: Metadata = {
  title: "Xác thực email",
  description: "Xác thực email để hoàn tất Workspace BioCRM.",
};

const errorMessages: Record<string, string> = {
  "bad-code-verifier":
    "Liên kết không khớp với trình duyệt đăng ký. Hãy yêu cầu liên kết mới để tiếp tục trên thiết bị này.",
  "expired-link": "Liên kết xác thực đã hết hạn hoặc đã được sử dụng.",
  "invalid-link": "Liên kết xác thực không hợp lệ.",
  "provision-failed":
    "Email đã được xác thực nhưng Workspace chưa hoàn tất. Hãy đăng nhập để thử lại an toàn.",
};

export default async function VerificationPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; error?: string }>;
}) {
  const parameters = await searchParams;
  const parsedEmail = emailSchema.safeParse(parameters.email);

  return (
    <AuthShell
      eyebrow="Còn một bước"
      title="Vui lòng xác thực email"
      description="Sau khi xác thực, BioCRM sẽ hoàn tất Workspace và đưa bạn vào Dashboard."
    >
      <VerificationWaiting
        initialEmail={parsedEmail.success ? parsedEmail.data : undefined}
        externalError={
          parameters.error ? errorMessages[parameters.error] : undefined
        }
      />
    </AuthShell>
  );
}
