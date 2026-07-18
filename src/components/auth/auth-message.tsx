import { Alert } from "@/src/components/ui/alert";
import type { ActionResult } from "@/src/lib/errors";

export function AuthMessage<T>({ state }: { state: ActionResult<T> }) {
  if (state.ok && state.message) {
    return <Alert tone="success">{state.message}</Alert>;
  }

  if (!state.ok && state.error) {
    return <Alert tone="danger">{state.error}</Alert>;
  }

  return null;
}

export function FieldError({
  errors,
  name,
}: {
  errors?: Record<string, string[]>;
  name: string;
}) {
  const message = errors?.[name]?.[0];
  return message ? (
    <p className="text-xs font-medium text-danger-strong">{message}</p>
  ) : null;
}
