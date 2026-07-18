import Link from "next/link";
import { redirect } from "next/navigation";
import { OpportunityKanban } from "@/src/components/opportunities/opportunity-kanban";
import { OpportunityList } from "@/src/components/opportunities/opportunity-list";
import { PageHeader } from "@/src/components/entity/page-header";
import { buttonVariants } from "@/src/components/ui/button";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import {
  getOpportunityBoard,
  getOpportunityFormOptions,
  getOpportunityList,
  type OpportunityListFilters,
} from "@/src/server/queries/opportunities";

type SearchParams = Record<string, string | string[] | undefined>;
const first = (params: SearchParams, key: string) => {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
};
const pageValue = (value: string | undefined) => {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
};
const selectClass =
  "min-h-10 rounded-xl border border-border bg-surface px-3 text-sm text-foreground";

export default async function OpportunitiesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect("/dang-nhap?redirectTo=/app/co-hoi");
  }
  if (!hasPermission(session.context.permissions, "opportunities.read")) {
    redirect("/app?error=forbidden");
  }
  const params = await searchParams;
  const view = first(params, "view") === "list" ? "list" : "kanban";
  const canWrite = hasPermission(
    session.context.permissions,
    "opportunities.write",
  );

  let content: React.ReactNode;
  if (view === "kanban") {
    const board = await getOpportunityBoard(
      session.context,
      first(params, "pipeline"),
    );
    content = (
      <div className="space-y-4">
        <form
          method="get"
          className="flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-surface p-4 shadow-card"
        >
          <input type="hidden" name="view" value="kanban" />
          <label className="grid gap-1 text-xs font-semibold text-muted">
            Pipeline
            <select
              name="pipeline"
              defaultValue={board.pipeline?.id ?? ""}
              className={selectClass}
            >
              {board.pipelines.map((pipeline) => (
                <option key={pipeline.id} value={pipeline.id}>
                  {pipeline.name}
                </option>
              ))}
            </select>
          </label>
          <button className={buttonVariants({ size: "sm" })}>Mở pipeline</button>
        </form>
        <OpportunityKanban
          stages={board.stages}
          initialOpportunities={board.opportunities}
          canWrite={canWrite}
        />
      </div>
    );
  } else {
    const filters: OpportunityListFilters = {
      page: pageValue(first(params, "page")),
      search: first(params, "q"),
      pipelineId: first(params, "pipeline"),
      stageId: first(params, "stage"),
      status: first(params, "status"),
      sort: first(params, "sort"),
      direction: first(params, "direction"),
    };
    const [result, options] = await Promise.all([
      getOpportunityList(session.context, filters),
      getOpportunityFormOptions(session.context),
    ]);
    content = (
      <OpportunityList
        result={result}
        filters={filters}
        options={options}
        canWrite={canWrite}
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Bán hàng"
        title="Cơ hội"
        description="Theo dõi giá trị, xác suất và bước tiếp theo trong từng pipeline."
        primaryAction={
          canWrite
            ? { label: "Thêm cơ hội", href: "/app/co-hoi/new" }
            : undefined
        }
      />
      <nav className="flex w-fit rounded-xl border border-border bg-surface p-1">
        <Link
          href="/app/co-hoi?view=kanban"
          className={buttonVariants({
            variant: view === "kanban" ? "secondary" : "ghost",
            size: "sm",
          })}
        >
          Kanban
        </Link>
        <Link
          href="/app/co-hoi?view=list"
          className={buttonVariants({
            variant: view === "list" ? "secondary" : "ghost",
            size: "sm",
          })}
        >
          Danh sách
        </Link>
      </nav>
      {content}
    </div>
  );
}
