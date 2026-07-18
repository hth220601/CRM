import { notFound, redirect } from "next/navigation";
import { ContactForm } from "@/src/components/contacts/contact-form";
import { PageHeader } from "@/src/components/entity/page-header";
import { hasPermission } from "@/src/lib/permissions";
import { resolveTenantSession } from "@/src/lib/tenant/context";
import { updateContactAction } from "@/src/server/actions/contacts";
import {
  getContactCustomerOptions,
  getContactDetail,
} from "@/src/server/queries/contacts";

export default async function EditContactPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await resolveTenantSession();
  if (session.status !== "ready") {
    redirect(`/dang-nhap?redirectTo=/app/lien-he/${id}/edit`);
  }
  if (!hasPermission(session.context.permissions, "contacts.write")) {
    redirect(`/app/lien-he/${id}?error=forbidden`);
  }
  const [contact, customers] = await Promise.all([
    getContactDetail(session.context, id),
    getContactCustomerOptions(session.context),
  ]);
  if (!contact || contact.deletedAt) notFound();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        eyebrow="Liên hệ"
        title={`Chỉnh sửa ${contact.fullName}`}
        description="Cập nhật vai trò, kênh liên lạc và trạng thái đồng ý."
      />
      <ContactForm
        action={updateContactAction.bind(null, id)}
        customers={customers}
        contact={contact}
      />
    </div>
  );
}
