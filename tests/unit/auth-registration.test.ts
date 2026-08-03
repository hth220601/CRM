import { describe, expect, it } from "vitest";
import {
  mapAuthError,
  normalizeRegistrationEmail,
  slugifyWorkspaceName,
} from "@/src/lib/auth/registration";

describe("authentication registration helpers", () => {
  it("normalizes registration email deterministically", () => {
    expect(normalizeRegistrationEmail("  Owner@Example.VN ")).toBe(
      "owner@example.vn",
    );
  });

  it.each([
    ["Công ty Cổ phần Sinh Học Việt", "cong-ty-co-phan-sinh-hoc-viet"],
    ["Đông Dược & Thiết Bị", "dong-duoc-thiet-bi"],
    ["***", "workspace-moi"],
    ["AI", "ai-workspace"],
  ])("creates a safe workspace slug for %s", (input, expected) => {
    expect(slugifyWorkspaceName(input)).toBe(expected);
  });

  it("maps unconfirmed login to a recoverable verification message", () => {
    const failure = mapAuthError(
      { code: "email_not_confirmed", status: 400 },
      "login",
    );
    expect(failure.code).toBe("AUTH_EMAIL_DELIVERY_FAILED");
    expect(failure.message).toContain("chưa được xác thực");
  });

  it("maps provider and rate-limit errors without exposing raw messages", () => {
    expect(
      mapAuthError(
        { code: "email_address_not_authorized", status: 403 },
        "signup",
      ).code,
    ).toBe("AUTH_EMAIL_DELIVERY_FAILED");
    expect(
      mapAuthError(
        { code: "over_email_send_rate_limit", status: 429 },
        "resend",
      ).code,
    ).toBe("AUTH_RATE_LIMITED");
  });

  it("distinguishes expired and cross-device PKCE callback failures", () => {
    expect(
      mapAuthError({ code: "otp_expired", status: 403 }, "callback").code,
    ).toBe("AUTH_CODE_EXPIRED");
    expect(
      mapAuthError({ code: "bad_code_verifier", status: 403 }, "callback")
        .code,
    ).toBe("AUTH_CALLBACK_INVALID");
  });
});
