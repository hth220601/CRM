import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ActivityQuickActions } from "@/src/components/activities/activity-quick-actions";
import { Badge } from "@/src/components/ui/badge";
import { buttonVariants } from "@/src/components/ui/button";
import type { CalendarResult } from "@/src/server/queries/activities";

function shiftDate(value: string, days: number) {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function dayLabel(value: string) {
  return new Intl.DateTimeFormat("vi-VN", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
  }).format(new Date(`${value}T00:00:00Z`));
}

function eventDay(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone,
  }).format(new Date(value));
}

function eventTime(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(new Date(value));
}

export function CalendarView({
  result,
  canWrite,
  timeZone,
}: {
  result: CalendarResult;
  canWrite: boolean;
  timeZone: string;
}) {
  const step = result.view === "week" ? 7 : 1;
  const href = (date: string, view = result.view) =>
    `/app/lich?view=${view}&date=${date}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 shadow-card sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <Link
            href={href(shiftDate(result.date, -step))}
            className={buttonVariants({ variant: "outline", size: "icon" })}
            aria-label="Kỳ trước"
          >
            <ChevronLeft />
          </Link>
          <Link
            href="/app/lich"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Hôm nay
          </Link>
          <Link
            href={href(shiftDate(result.date, step))}
            className={buttonVariants({ variant: "outline", size: "icon" })}
            aria-label="Kỳ sau"
          >
            <ChevronRight />
          </Link>
          <p className="ml-2 text-sm font-semibold">
            {result.view === "week"
              ? `${dayLabel(result.from)} – ${dayLabel(result.to)}`
              : dayLabel(result.date)}
          </p>
        </div>
        <div className="flex rounded-xl border border-border p-1">
          <Link
            href={href(result.date, "day")}
            className={buttonVariants({
              variant: result.view === "day" ? "secondary" : "ghost",
              size: "sm",
            })}
          >
            Ngày
          </Link>
          <Link
            href={href(result.date, "week")}
            className={buttonVariants({
              variant: result.view === "week" ? "secondary" : "ghost",
              size: "sm",
            })}
          >
            Tuần
          </Link>
        </div>
      </div>

      <div
        className={`grid gap-3 ${result.view === "week" ? "xl:grid-cols-7" : ""}`}
      >
        {result.days.map((day) => {
          const events = result.events.filter(
            (event) => event.startsAt && eventDay(event.startsAt, timeZone) === day,
          );
          return (
            <section
              key={day}
              className="min-h-56 rounded-2xl border border-border bg-surface p-3 shadow-card"
            >
              <h2 className="border-b border-border pb-2 text-sm font-semibold capitalize">
                {dayLabel(day)}
              </h2>
              <div className="mt-3 space-y-2">
                {events.map((event) => (
                  <article
                    key={event.id}
                    className="rounded-xl border border-primary/15 bg-primary-soft/25 p-3"
                  >
                    <div className="flex items-start gap-2">
                      <span
                        className="mt-1 size-2 shrink-0 rounded-full bg-primary"
                        style={{
                          backgroundColor: event.typeColor ?? undefined,
                        }}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-primary">
                          {event.startsAt
                            ? eventTime(event.startsAt, timeZone)
                            : ""}
                        </p>
                        <Link
                          href={`/app/hoat-dong/${event.id}`}
                          className="mt-0.5 block text-sm font-semibold hover:text-primary"
                        >
                          {event.title}
                        </Link>
                        <p className="mt-1 truncate text-xs text-muted">
                          {event.customerName ?? event.typeName}
                        </p>
                        <Badge className="mt-2">{event.priority}</Badge>
                      </div>
                    </div>
                    {canWrite ? (
                      <div className="mt-3 border-t border-border/70 pt-2">
                        <ActivityQuickActions
                          activityId={event.id}
                          status={event.status}
                          dueAt={event.dueAt}
                          returnTo="/app/lich"
                        />
                      </div>
                    ) : null}
                  </article>
                ))}
                {events.length === 0 ? (
                  <p className="py-8 text-center text-xs text-muted">
                    Không có lịch.
                  </p>
                ) : null}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
