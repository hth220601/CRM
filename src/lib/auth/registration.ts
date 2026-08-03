import type { AuthError } from "@supabase/supabase-js";

export type AuthFailure = {
  code:
    | "AUTH_CALLBACK_INVALID"
    | "AUTH_CODE_EXPIRED"
    | "AUTH_EMAIL_DELIVERY_FAILED"
    | "AUTH_RATE_LIMITED"
    | "AUTH_SESSION_FAILED"
    | "AUTH_SIGNUP_FAILED";
  message: string;
};

export function normalizeRegistrationEmail(value: string) {
  return value.trim().toLowerCase();
}

export function slugifyWorkspaceName(value: string) {
  const normalized = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");

  if (normalized.length >= 3) return normalized;
  return normalized ? `${normalized}-workspace` : "workspace-moi";
}

export function mapAuthError(
  error: Pick<AuthError, "code" | "status"> | null | undefined,
  operation:
    | "callback"
    | "login"
    | "magic-link"
    | "password-reset"
    | "resend"
    | "signup",
): AuthFailure {
  const code = error?.code;

  if (
    code === "over_email_send_rate_limit" ||
    code === "over_request_rate_limit" ||
    error?.status === 429
  ) {
    return {
      code: "AUTH_RATE_LIMITED",
      message:
        "Hệ thống email đang giới hạn tần suất. Vui lòng chờ ít phút rồi thử lại.",
    };
  }

  if (code === "email_address_not_authorized") {
    return {
      code: "AUTH_EMAIL_DELIVERY_FAILED",
      message:
        "Dịch vụ email production chưa cho phép gửi tới địa chỉ này. Quản trị viên cần cấu hình SMTP riêng.",
    };
  }

  if (code === "email_address_invalid" || code === "validation_failed") {
    return {
      code: "AUTH_SIGNUP_FAILED",
      message: "Địa chỉ email không hợp lệ hoặc không nhận được email xác thực.",
    };
  }

  if (code === "email_provider_disabled" || code === "signup_disabled") {
    return {
      code: "AUTH_SIGNUP_FAILED",
      message: "Đăng ký bằng email đang bị tắt trong cấu hình Supabase Auth.",
    };
  }

  if (code === "email_not_confirmed") {
    return {
      code: "AUTH_EMAIL_DELIVERY_FAILED",
      message:
        "Tài khoản chưa được xác thực. Vui lòng kiểm tra email hoặc gửi lại email xác thực.",
    };
  }

  if (
    code === "otp_expired" ||
    code === "flow_state_expired" ||
    code === "flow_state_not_found"
  ) {
    return {
      code: "AUTH_CODE_EXPIRED",
      message: "Liên kết xác thực đã hết hạn hoặc đã được sử dụng.",
    };
  }

  if (code === "bad_code_verifier") {
    return {
      code: "AUTH_CALLBACK_INVALID",
      message:
        "Liên kết không khớp với trình duyệt đăng ký. Vui lòng dùng liên kết xác thực mới.",
    };
  }

  if (operation === "callback") {
    return {
      code: "AUTH_CALLBACK_INVALID",
      message: "Liên kết xác thực không hợp lệ hoặc không còn hiệu lực.",
    };
  }

  if (
    operation === "resend" ||
    operation === "password-reset" ||
    operation === "magic-link"
  ) {
    return {
      code: "AUTH_EMAIL_DELIVERY_FAILED",
      message: "Chưa thể gửi email. Vui lòng thử lại hoặc liên hệ quản trị viên.",
    };
  }

  return {
    code: operation === "login" ? "AUTH_SESSION_FAILED" : "AUTH_SIGNUP_FAILED",
    message:
      operation === "login"
        ? "Email hoặc mật khẩu chưa chính xác."
        : "Chưa thể tạo tài khoản. Vui lòng thử lại.",
  };
}
