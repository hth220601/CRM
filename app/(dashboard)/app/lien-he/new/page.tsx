import { redirect } from "next/navigation";
import { ContactForm } from "@/src/components/contacts/contact-form";
import { PageHeader } from "@/src/components/entity/page-header";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { createContactAction } from "@/src/server/actions/contacts";
import { getContactCustomerOptions } from "@/src/server/queries/contacts";

export default async function NewContactPage({
  searchParams,
}: {
  searchParams: Promise<{ customer?: string | string[] }>;
}) {
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect("/dang-nhap?redirectTo=/app/lien-he/new");
  }
  if (!hasPermission(session.context.permissions, "contacts.write")) {
    redirect("/app/lien-he?error=forbidden");
  }
  const customers = await getContactCustomerOptions(session.context);
  const rawCustomer = (await searchParams).customer;
  const preferredCustomerId = Array.isArray(rawCustomer)
    ? rawCustomer[0]
    : rawCustomer;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        eyebrow="Liên hệ"
        title="Thêm liên hệ"
        description="Tạo người liên hệ và kiểm tra trùng trước khi lưu."
      />
      <ContactForm
        action={createContactAction}
        customers={customers}
        preferredCustomerId={preferredCustomerId}
      />
    </div>
  );
}
