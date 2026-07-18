import { redirect } from "next/navigation";
import { ContactList } from "@/src/components/contacts/contact-list";
import { PageHeader } from "@/src/components/entity/page-header";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import {
  getContactCustomerOptions,
  getContactList,
  type ContactListFilters,
} from "@/src/server/queries/contacts";

type SearchParams = Record<string, string | string[] | undefined>;

function first(params: SearchParams, key: string) {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

export default async function ContactsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const session = await resolveTenantSession();
  if (session.status !== "ready") redirect("/dang-nhap?redirectTo=/app/lien-he");
  if (!hasPermission(session.context.permissions, "contacts.read")) {
    redirect("/app?error=forbidden");
  }
  const params = await searchParams;
  const page = Number(first(params, "page"));
  const role = first(params, "role");
  const filters: ContactListFilters = {
    page: Number.isSafeInteger(page) && page > 0 ? page : undefined,
    search: first(params, "q"),
    customerId: first(params, "customer"),
    status: first(params, "status"),
    role: ["decision_maker", "influencer", "primary"].includes(role ?? "")
      ? (role as ContactListFilters["role"])
      : undefined,
    deleted: first(params, "deleted") === "true",
    sort: first(params, "sort"),
    direction: first(params, "direction"),
  };
  const [result, customers] = await Promise.all([
    getContactList(session.context, filters),
    getContactCustomerOptions(session.context),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="CRM"
        title={filters.deleted ? "Liên hệ đã xóa" : "Liên hệ"}
        description="Quản lý người liên hệ, vai trò quyết định mua và trạng thái đồng ý liên lạc."
        primaryAction={
          hasPermission(session.context.permissions, "contacts.write") &&
          !filters.deleted
            ? { label: "Thêm liên hệ", href: "/app/lien-he/new" }
            : undefined
        }
      />
      <ContactList result={result} filters={filters} customers={customers} />
    </div>
  );
}
