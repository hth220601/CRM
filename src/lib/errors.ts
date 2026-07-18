export class AppError extends Error {
  constructor(
    message: string,
    readonly code:
      | "AUTH_REQUIRED"
      | "FORBIDDEN"
      | "NOT_FOUND"
      | "VALIDATION"
      | "CONFLICT"
      | "RATE_LIMITED"
      | "CONFIGURATION"
      | "INTERNAL",
    readonly status: number,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function toSafeError(error: unknown) {
  if (error instanceof AppError) return error;
  return new AppError(
    "Đã xảy ra lỗi ngoài dự kiến. Vui lòng thử lại.",
    "INTERNAL",
    500,
  );
}

export type ActionResult<T = undefined> =
  | { ok: true; data: T; message?: string }
  | {
      ok: false;
      error: string;
      code?: AppError["code"];
      fieldErrors?: Record<string, string[]>;
    };

