import { cn } from "@/src/lib/utils";

export function Badge({
  className,
  tone = "neutral",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & {
  tone?: "neutral" | "primary" | "success" | "warning" | "danger" | "sky";
}) {
  const tones = {
    neutral: "bg-ink/6 text-muted-strong",
    primary: "bg-primary/10 text-primary-strong",
    success: "bg-success/12 text-success-strong",
    warning: "bg-warning/16 text-warning-strong",
    danger: "bg-danger/11 text-danger-strong",
    sky: "bg-sky/11 text-sky-strong",
  };

  return (
    <span
      className={cn(
        "inline-flex min-h-6 items-center rounded-full px-2.5 py-0.5 text-xs font-semibold",
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}

