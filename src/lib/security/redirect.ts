const INTERNAL_REDIRECT_ORIGIN = "https://biocrm.invalid";

const ALLOWED_DESTINATIONS = [
  "/app",
  "/onboarding",
  "/dat-lai-mat-khau",
  "/loi-moi/",
] as const;

function isAllowedDestination(pathname: string) {
  return ALLOWED_DESTINATIONS.some((destination) =>
    destination.endsWith("/")
      ? pathname.startsWith(destination)
      : pathname === destination || pathname.startsWith(`${destination}/`),
  );
}

export function safeInternalRedirect(
  value: string | null | undefined,
  fallback = "/app",
) {
  if (
    !value ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    /[\u0000-\u001f\u007f]/u.test(value)
  ) {
    return fallback;
  }

  try {
    const destination = new URL(value, INTERNAL_REDIRECT_ORIGIN);
    if (
      destination.origin !== INTERNAL_REDIRECT_ORIGIN ||
      !isAllowedDestination(destination.pathname)
    ) {
      return fallback;
    }

    return `${destination.pathname}${destination.search}${destination.hash}`;
  } catch {
    return fallback;
  }
}
