"use client";

import { FeatureError } from "@/src/components/workbench/feature-error";

export default function FilesError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <FeatureError reset={reset} />
  );
}
