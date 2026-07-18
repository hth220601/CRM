"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert } from "@/src/components/ui/alert";
import { Badge } from "@/src/components/ui/badge";
import { transitionOpportunityStageAction } from "@/src/server/actions/opportunities";
import type {
  OpportunityListRow,
  StageOption,
} from "@/src/server/queries/opportunities";

function money(value: string, currency: string) {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency,
    maximumFractionDigits: currency === "VND" ? 0 : 2,
  }).format(Number(value) || 0);
}

export function OpportunityKanban({
  stages,
  initialOpportunities,
  canWrite,
}: {
  stages: StageOption[];
  initialOpportunities: OpportunityListRow[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [opportunities, setOpportunities] = useState(initialOpportunities);
  const [error, setError] = useState("");
  const [movingId, setMovingId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const move = (opportunityId: string, stageId: string) => {
    const current = opportunities.find((item) => item.id === opportunityId);
    const target = stages.find((stage) => stage.id === stageId);
    if (!current || !target || current.stageId === stageId || !canWrite) return;
    const snapshot = opportunities;
    setError("");
    setMovingId(opportunityId);
    setOpportunities((items) =>
      items.map((item) =>
        item.id === opportunityId
          ? {
              ...item,
              stageId,
              stageName: target.name,
              stageType: target.stageType,
              stageColor: target.color,
              stageSortOrder: target.sortOrder,
              probability: target.probability,
            }
          : item,
      ),
    );
    startTransition(async () => {
      const result = await transitionOpportunityStageAction(
        opportunityId,
        stageId,
      );
      if (!result.ok) {
        setOpportunities(snapshot);
        setError(result.error);
      } else {
        router.refresh();
      }
      setMovingId(null);
    });
  };

  if (stages.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-surface py-16 text-center text-sm text-muted">
        Pipeline chưa có giai đoạn hoạt động.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error ? (
        <Alert tone="danger" title="Chưa thể chuyển giai đoạn">
          {error}
        </Alert>
      ) : null}
      <div className="flex snap-x gap-4 overflow-x-auto pb-4">
        {stages.map((stage) => {
          const cards = opportunities.filter(
            (opportunity) => opportunity.stageId === stage.id,
          );
          const total = cards.reduce(
            (sum, opportunity) => sum + Number(opportunity.expectedValue || 0),
            0,
          );
          return (
            <section
              key={stage.id}
              className="w-[300px] shrink-0 snap-start rounded-2xl border border-border bg-app/60 p-3"
              onDragOver={(event) => {
                if (canWrite) event.preventDefault();
              }}
              onDrop={(event) => {
                event.preventDefault();
                move(event.dataTransfer.getData("text/plain"), stage.id);
              }}
            >
              <header className="mb-3 rounded-xl bg-surface p-3 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="size-2.5 shrink-0 rounded-full bg-primary"
                      style={{ backgroundColor: stage.color ?? undefined }}
                    />
                    <h2 className="truncate text-sm font-semibold">{stage.name}</h2>
                  </div>
                  <Badge>{cards.length}</Badge>
                </div>
                <p className="mt-2 text-xs text-muted">
                  Tổng giá trị: {new Intl.NumberFormat("vi-VN").format(total)}
                </p>
              </header>
              <div className="space-y-3">
                {cards.map((opportunity) => (
                  <article
                    key={opportunity.id}
                    draggable={canWrite && !isPending}
                    onDragStart={(event) => {
                      event.dataTransfer.setData("text/plain", opportunity.id);
                      event.dataTransfer.effectAllowed = "move";
                    }}
                    className={`rounded-xl border border-border bg-surface p-4 shadow-xs transition ${
                      movingId === opportunity.id ? "opacity-60" : ""
                    } ${canWrite ? "cursor-grab active:cursor-grabbing" : ""}`}
                  >
                    <Link
                      href={`/app/co-hoi/${opportunity.id}`}
                      className="block font-semibold hover:text-primary"
                    >
                      {opportunity.name}
                    </Link>
                    <p className="mt-1 truncate text-xs text-muted">
                      {opportunity.code} · {opportunity.customerName ?? "—"}
                    </p>
                    <p className="mt-3 text-sm font-semibold">
                      {money(
                        opportunity.expectedValue,
                        opportunity.currencyCode,
                      )}
                    </p>
                    <div className="mt-3 flex items-center justify-between text-xs text-muted">
                      <span>{opportunity.probability}%</span>
                      <span>
                        {opportunity.expectedCloseDate
                          ? new Intl.DateTimeFormat("vi-VN").format(
                              new Date(
                                `${opportunity.expectedCloseDate}T00:00:00`,
                              ),
                            )
                          : "Chưa có ngày chốt"}
                      </span>
                    </div>
                    {canWrite ? (
                      <label className="mt-3 grid gap-1 text-xs font-semibold text-muted">
                        Chuyển giai đoạn
                        <select
                          value={opportunity.stageId}
                          disabled={isPending && movingId === opportunity.id}
                          onChange={(event) =>
                            move(opportunity.id, event.target.value)
                          }
                          className="min-h-9 rounded-lg border border-border bg-surface px-2 text-xs text-foreground"
                        >
                          {stages.map((option) => (
                            <option key={option.id} value={option.id}>
                              {option.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : null}
                  </article>
                ))}
                {cards.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border py-8 text-center text-xs text-muted">
                    Thả cơ hội vào đây.
                  </div>
                ) : null}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
