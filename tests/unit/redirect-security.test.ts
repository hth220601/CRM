import { describe, expect, it } from "vitest";
import { safeInternalRedirect } from "@/src/lib/security/redirect";

describe("safeInternalRedirect", () => {
  it.each([
    ["/app", "/app"],
    ["/app/khach-hang?trang=2#bo-loc", "/app/khach-hang?trang=2#bo-loc"],
    ["/onboarding", "/onboarding"],
    ["/dat-lai-mat-khau", "/dat-lai-mat-khau"],
    ["/loi-moi/token-hop-le", "/loi-moi/token-hop-le"],
  ])("accepts an allow-listed internal destination", (value, expected) => {
    expect(safeInternalRedirect(value)).toBe(expected);
  });

  it.each([
    "https://evil.example",
    "//evil.example/path",
    "/\\evil.example/path",
    "\\\\evil.example/path",
    "/khong-duoc-phep",
    "/app\nLocation: https://evil.example",
  ])("rejects an unsafe destination: %s", (value) => {
    expect(safeInternalRedirect(value)).toBe("/app");
  });

  it("uses the caller-provided fallback for missing input", () => {
    expect(safeInternalRedirect(undefined, "/onboarding")).toBe("/onboarding");
  });
});
