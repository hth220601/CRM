import * as React from "react";
import { cn } from "@/src/lib/utils";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, invalid, ...props }, ref) => (
    <input
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(
        "flex min-h-11 w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-sm text-foreground shadow-xs outline-none transition placeholder:text-muted/70 focus:border-primary/55 focus:ring-3 focus:ring-primary/12 disabled:cursor-not-allowed disabled:bg-ink/3 disabled:opacity-65",
        invalid &&
          "border-danger/60 focus:border-danger focus:ring-danger/12",
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = "Input";

