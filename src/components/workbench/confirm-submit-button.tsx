"use client";

import type { ButtonHTMLAttributes } from "react";
import { buttonVariants } from "@/src/components/ui/button";
import { cn } from "@/src/lib/utils";

export function ConfirmSubmitButton({
  confirmation,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { confirmation: string }) {
  return (
    <button
      type="submit"
      className={cn(
        buttonVariants({ variant: "ghost", size: "sm" }),
        className,
      )}
      onClick={(event) => {
        if (!window.confirm(confirmation)) event.preventDefault();
      }}
      {...props}
    >
      {children}
    </button>
  );
}
