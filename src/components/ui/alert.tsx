import { CircleAlert, CircleCheck, Info } from "lucide-react";
import { cn } from "@/src/lib/utils";

type AlertTone = "info" | "success" | "danger";

const styles: Record<AlertTone, string> = {
  info: "border-sky/25 bg-sky/8 text-sky-strong",
  success: "border-success/25 bg-success/8 text-success-strong",
  danger: "border-danger/25 bg-danger/8 text-danger-strong",
};

const icons = {
  info: Info,
  success: CircleCheck,
  danger: CircleAlert,
};

export function Alert({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: AlertTone;
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const Icon = icons[tone];

  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "flex gap-3 rounded-xl border px-3.5 py-3 text-sm leading-5",
        styles[tone],
        className,
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div>
        {title ? <p className="font-semibold">{title}</p> : null}
        <div className={title ? "mt-0.5 opacity-90" : undefined}>{children}</div>
      </div>
    </div>
  );
}

